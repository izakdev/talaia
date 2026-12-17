// Package mqtt lee mensajes retenidos de un broker MQTT 3.1.1.
//
// Solo sabe conectarse, suscribirse y desconectarse: no hay código para
// publicar, porque un mensaje podría accionar un dispositivo.
// Referencia: https://docs.oasis-open.org/mqtt/mqtt/v3.1.1/mqtt-v3.1.1.html
package mqtt

import (
	"bufio"
	"context"
	"crypto/rand"
	"crypto/tls"
	"encoding/binary"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"math"
	"net"
	"net/url"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/izakdev/talaia/internal/integrations"
)

// Puertos si la dirección no indica otro.
const (
	DefaultPort    = 1883
	DefaultTLSPort = 8883
)

const (
	dialTimeout = 5 * time.Second
	readTimeout = 5 * time.Second
	// silence es lo que se espera a los tópicos que faltan tras el último mensaje.
	silence          = time.Second
	keepAliveSeconds = 30
	maxPacket        = 8 << 20
)

// Primer byte de cada paquete que se envía y tipos de los que se reciben.
const (
	sendConnect    = 0x10
	sendSubscribe  = 0x82
	sendDisconnect = 0xe0

	typeConnack = 2
	typePublish = 3
	typeSuback  = 9
)

// Address es el destino de una conexión.
type Address struct {
	Host string
	Port int
	TLS  bool
	// Path es la ruta sin la barra inicial; vacía si no hay.
	Path string
}

// ParseURL lee una dirección mqtt://host[:puerto][/ruta] o mqtts://….
func ParseURL(base string) (Address, error) {
	u, err := url.Parse(base)
	if err != nil || (u.Scheme != "mqtt" && u.Scheme != "mqtts") || u.Hostname() == "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" {
		return Address{}, errors.New("la dirección debe tener la forma mqtt://host[:puerto] o mqtts://host[:puerto]")
	}
	a := Address{Host: u.Hostname(), Port: DefaultPort, TLS: u.Scheme == "mqtts", Path: strings.TrimPrefix(u.Path, "/")}
	if a.TLS {
		a.Port = DefaultTLSPort
	}
	if p := u.Port(); p != "" {
		a.Port, err = strconv.Atoi(p)
		if err != nil || a.Port < 1 || a.Port > 65535 {
			return Address{}, errors.New("puerto no válido")
		}
	}
	return a, nil
}

// Session es una conexión abierta con el broker. No admite uso concurrente.
type Session struct {
	conn     net.Conn
	r        *bufio.Reader
	ctx      context.Context
	stop     func() bool
	packetID uint16
}

func fail(code, format string, args ...any) error {
	return &integrations.Error{Code: code, Err: fmt.Errorf(format, args...)}
}

// Dial se conecta al broker de cfg. La sesión termina, como tarde, con ctx.
func Dial(ctx context.Context, cfg integrations.Config) (*Session, error) {
	address, err := ParseURL(cfg.BaseURL)
	if err != nil {
		return nil, fail(integrations.CodeInternal, "%v", err)
	}
	connect, err := connectBody(cfg)
	if err != nil {
		return nil, err
	}
	dialCtx, cancel := context.WithTimeout(ctx, dialTimeout)
	defer cancel()
	target := net.JoinHostPort(address.Host, strconv.Itoa(address.Port))
	var conn net.Conn
	if address.TLS {
		dialer := tls.Dialer{Config: &tls.Config{InsecureSkipVerify: cfg.TLSSkipVerify, MinVersion: tls.VersionTLS12}}
		conn, err = dialer.DialContext(dialCtx, "tcp", target)
	} else {
		conn, err = (&net.Dialer{}).DialContext(dialCtx, "tcp", target)
	}
	if err != nil {
		return nil, err
	}
	s := &Session{conn: conn, r: bufio.NewReader(conn), ctx: ctx}
	// Si se cancela la consulta, se corta cualquier lectura en curso.
	s.stop = context.AfterFunc(ctx, func() { conn.Close() })
	if err := s.handshake(connect); err != nil {
		s.stop()
		conn.Close()
		return nil, err
	}
	return s, nil
}

func (s *Session) handshake(connect []byte) error {
	deadline := s.deadline(readTimeout)
	if err := s.send(sendConnect, connect, deadline); err != nil {
		return err
	}
	kind, body, err := s.receive(deadline, deadline)
	if err != nil {
		return s.readError(err)
	}
	if kind != typeConnack || len(body) != 2 {
		return fail(integrations.CodeBadResponse, "el servidor no habla MQTT")
	}
	switch body[1] {
	case 0:
		return nil
	case 4, 5: // credenciales incorrectas y sin autorización
		return fail(integrations.CodeUnauthorized, "el broker rechaza el acceso (%d)", body[1])
	}
	return fail(integrations.CodeBadResponse, "el broker rechaza la conexión (%d)", body[1])
}

// Read se suscribe a tópicos exactos, sin comodines, y devuelve los mensajes que
// llegan. Los que faltan, porque no existen o no hay permiso, no son un error.
func (s *Session) Read(topics []string) (map[string][]byte, error) {
	got := make(map[string][]byte, len(topics))
	if len(topics) == 0 {
		return got, nil
	}
	s.packetID++
	body := binary.BigEndian.AppendUint16(nil, s.packetID)
	wanted := make(map[string]bool, len(topics))
	for _, topic := range topics {
		var err error
		if body, err = appendString(body, topic); err != nil {
			return nil, err
		}
		body = append(body, 0) // QoS 0
		wanted[topic] = true
	}
	end := s.deadline(readTimeout)
	if err := s.send(sendSubscribe, body, end); err != nil {
		return nil, err
	}
	subscribed := false
	for len(got) < len(wanted) {
		wait := end
		if quiet := time.Now().Add(silence); subscribed && quiet.Before(end) {
			wait = quiet
		}
		kind, body, err := s.receive(wait, end)
		if err != nil {
			if subscribed && errors.Is(err, errSilence) && s.ctx.Err() == nil {
				return got, nil
			}
			return nil, s.readError(err)
		}
		switch kind {
		case typeSuback:
			if len(body) >= 2 && binary.BigEndian.Uint16(body) == s.packetID {
				subscribed = true
			}
		case typePublish:
			topic, payload, ok := cutString(body)
			if !ok {
				return nil, fail(integrations.CodeBadResponse, "mensaje MQTT mal formado")
			}
			if wanted[topic] {
				got[topic] = payload
			}
		}
	}
	return got, nil
}

// Close se despide del broker y cierra la conexión.
func (s *Session) Close() {
	s.stop()
	s.send(sendDisconnect, nil, time.Now().Add(time.Second))
	s.conn.Close()
}

// deadline es el plazo de una operación, sin pasar del de la consulta.
func (s *Session) deadline(limit time.Duration) time.Time {
	end := time.Now().Add(limit)
	if d, ok := s.ctx.Deadline(); ok && d.Before(end) {
		return d
	}
	return end
}

func (s *Session) send(head byte, body []byte, deadline time.Time) error {
	s.conn.SetWriteDeadline(deadline)
	packet := binary.AppendUvarint([]byte{head}, uint64(len(body)))
	_, err := s.conn.Write(append(packet, body...))
	return err
}

// errSilence: no ha empezado ningún paquete en el tiempo de espera.
var errSilence = fmt.Errorf("sin mensajes: %w", os.ErrDeadlineExceeded)

// receive espera el comienzo de un paquete hasta wait y, una vez empezado, lo lee
// entero hasta end, para no perder la sincronía con el broker.
func (s *Session) receive(wait, end time.Time) (kind byte, body []byte, err error) {
	s.conn.SetReadDeadline(wait)
	head, err := s.r.ReadByte()
	if errors.Is(err, os.ErrDeadlineExceeded) {
		return 0, nil, errSilence
	}
	if err != nil {
		return 0, nil, err
	}
	s.conn.SetReadDeadline(end)
	size := 0
	for shift := 0; ; shift += 7 {
		b, err := s.r.ReadByte()
		if err != nil {
			return 0, nil, err
		}
		size |= int(b&0x7f) << shift
		if b&0x80 == 0 {
			break
		}
		if shift == 21 { // la longitud ocupa 4 bytes como máximo
			return 0, nil, fail(integrations.CodeBadResponse, "longitud MQTT no válida")
		}
	}
	if size > maxPacket {
		return 0, nil, fail(integrations.CodeBadResponse, "mensaje MQTT demasiado grande")
	}
	body = make([]byte, size)
	if _, err := io.ReadFull(s.r, body); err != nil {
		return 0, nil, err
	}
	return head >> 4, body, nil
}

// readError da un código público a una lectura fallida.
func (s *Session) readError(err error) error {
	switch {
	case s.ctx.Err() != nil:
		return s.ctx.Err()
	case errors.Is(err, os.ErrDeadlineExceeded):
		return fail(integrations.CodeTimeout, "%w", err)
	case errors.Is(err, io.EOF), errors.Is(err, io.ErrUnexpectedEOF):
		return fail(integrations.CodeBadResponse, "el servidor ha cerrado la conexión")
	}
	return err
}

func connectBody(cfg integrations.Config) ([]byte, error) {
	id := make([]byte, 4)
	if _, err := rand.Read(id); err != nil {
		return nil, fail(integrations.CodeInternal, "%w", err)
	}
	flags := byte(0x02) // sesión limpia
	// Un identificador distinto cada vez: con uno repetido, el broker expulsa al anterior.
	fields := []string{"talaia-" + hex.EncodeToString(id)}
	if cfg.Username != "" {
		flags |= 0x80 | 0x40 // usuario y contraseña
		fields = append(fields, cfg.Username, cfg.Secret)
	}
	body := []byte{0, 4, 'M', 'Q', 'T', 'T', 4, flags, 0, keepAliveSeconds}
	for _, field := range fields {
		var err error
		if body, err = appendString(body, field); err != nil {
			return nil, err
		}
	}
	return body, nil
}

func appendString(b []byte, value string) ([]byte, error) {
	if len(value) > math.MaxUint16 {
		return nil, fail(integrations.CodeInternal, "texto demasiado largo para MQTT")
	}
	return append(binary.BigEndian.AppendUint16(b, uint16(len(value))), value...), nil
}

func cutString(b []byte) (string, []byte, bool) {
	if len(b) < 2 {
		return "", nil, false
	}
	n := int(binary.BigEndian.Uint16(b))
	if len(b) < 2+n {
		return "", nil, false
	}
	return string(b[2 : 2+n]), b[2+n:], true
}
