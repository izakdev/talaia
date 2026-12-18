// Package mqtttest es un broker MQTT simulado para las pruebas.
package mqtttest

import (
	"bufio"
	"encoding/binary"
	"io"
	"net"
	"sync"
	"testing"
)

// Broker acepta conexiones MQTT 3.1.1 y entrega los mensajes retenidos de los
// tópicos exactos que se piden. Configúralo antes de Start.
type Broker struct {
	// Username y Password vacíos: acceso sin credenciales.
	Username, Password string
	Retained           map[string]string
	// Denied son los tópicos que se rechazan al suscribirse.
	Denied map[string]bool

	mu        sync.Mutex
	packets   []byte
	clientIDs []string
	topics    []string
}

// Start arranca el broker y devuelve su dirección mqtt://.
func (b *Broker) Start(t *testing.T) string {
	t.Helper()
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { ln.Close() })
	go func() {
		for {
			conn, err := ln.Accept()
			if err != nil {
				return
			}
			go b.serve(conn)
		}
	}()
	return "mqtt://" + ln.Addr().String()
}

// Packets devuelve los tipos de los paquetes recibidos, en orden.
func (b *Broker) Packets() []byte {
	b.mu.Lock()
	defer b.mu.Unlock()
	return append([]byte(nil), b.packets...)
}

// ClientIDs devuelve los identificadores con los que se han conectado.
func (b *Broker) ClientIDs() []string {
	b.mu.Lock()
	defer b.mu.Unlock()
	return append([]string(nil), b.clientIDs...)
}

// Topics devuelve los tópicos pedidos en las suscripciones, en orden.
func (b *Broker) Topics() []string {
	b.mu.Lock()
	defer b.mu.Unlock()
	return append([]string(nil), b.topics...)
}

func (b *Broker) serve(conn net.Conn) {
	defer conn.Close()
	r := bufio.NewReader(conn)
	for {
		head, err := r.ReadByte()
		if err != nil {
			return
		}
		size, err := binary.ReadUvarint(r) // misma codificación que la longitud de MQTT
		if err != nil || size > 1<<20 {
			return
		}
		body := make([]byte, size)
		if _, err := io.ReadFull(r, body); err != nil {
			return
		}
		b.mu.Lock()
		b.packets = append(b.packets, head>>4)
		b.mu.Unlock()
		switch head >> 4 {
		case 1:
			code := b.connect(body)
			conn.Write([]byte{0x20, 2, 0, code})
			if code != 0 {
				return
			}
		case 8:
			b.subscribe(conn, body)
		case 14:
			return
		}
	}
}

func next(b []byte) (string, []byte) {
	n := int(binary.BigEndian.Uint16(b))
	return string(b[2 : 2+n]), b[2+n:]
}

func (b *Broker) connect(body []byte) byte {
	_, rest := next(body)
	flags := rest[1]
	id, rest := next(rest[4:])
	b.mu.Lock()
	b.clientIDs = append(b.clientIDs, id)
	b.mu.Unlock()
	var username, password string
	if flags&0x80 != 0 {
		username, rest = next(rest)
	}
	if flags&0x40 != 0 {
		password, _ = next(rest)
	}
	if username != b.Username || password != b.Password {
		return 5
	}
	return 0
}

func (b *Broker) subscribe(conn net.Conn, body []byte) {
	ack := append([]byte(nil), body[:2]...)
	var topics []string
	for rest := body[2:]; len(rest) > 0; rest = rest[1:] {
		var topic string
		topic, rest = next(rest)
		b.mu.Lock()
		b.topics = append(b.topics, topic)
		b.mu.Unlock()
		if b.Denied[topic] {
			ack = append(ack, 0x80)
			continue
		}
		ack = append(ack, 0)
		topics = append(topics, topic)
	}
	conn.Write(packet(0x90, ack))
	for _, topic := range topics {
		if payload, ok := b.Retained[topic]; ok {
			message := binary.BigEndian.AppendUint16(nil, uint16(len(topic)))
			conn.Write(packet(0x31, append(append(message, topic...), payload...)))
		}
	}
}

func packet(head byte, body []byte) []byte {
	return append(binary.AppendUvarint([]byte{head}, uint64(len(body))), body...)
}
