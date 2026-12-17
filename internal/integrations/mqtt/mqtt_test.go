package mqtt

import (
	"bytes"
	"context"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"regexp"
	"strings"
	"testing"
	"time"

	"github.com/izakdev/talaia/internal/integrations"
	"github.com/izakdev/talaia/internal/integrations/mqtt/mqtttest"
)

func dial(t *testing.T, cfg integrations.Config) *Session {
	t.Helper()
	s, err := Dial(t.Context(), cfg)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(s.Close)
	return s
}

func TestParseURL(t *testing.T) {
	for base, want := range map[string]Address{
		"mqtt://a":                           {Host: "a", Port: 1883},
		"mqtts://a":                          {Host: "a", Port: 8883, TLS: true},
		"mqtt://[2001:db8::1]:1884/casa/z2m": {Host: "2001:db8::1", Port: 1884, Path: "casa/z2m"},
	} {
		if got, err := ParseURL(base); err != nil || got != want {
			t.Errorf("%s: %+v, %v", base, got, err)
		}
	}
	for _, base := range []string{"", "http://a", "mqtt://", "mqtt://:1883", "mqtt://u:p@a", "mqtt://a?x=1", "mqtt://a#b", "mqtt://a:70000", "mqtt://a:0"} {
		if got, err := ParseURL(base); err == nil {
			t.Errorf("%q admitida: %+v", base, got)
		}
	}
}

func TestReadReturnsRetained(t *testing.T) {
	big := strings.Repeat("x", 200<<10)
	broker := &mqtttest.Broker{Retained: map[string]string{"a/b": "uno", "a/c": big, "a/otro": "no pedido"}}
	s := dial(t, integrations.Config{BaseURL: broker.Start(t)})
	started := time.Now()
	got, err := s.Read([]string{"a/b", "a/c"})
	if err != nil || len(got) != 2 || string(got["a/b"]) != "uno" || string(got["a/c"]) != big {
		t.Fatalf("%d tópicos, %v", len(got), err)
	}
	if time.Since(started) > time.Second {
		t.Fatal("espera aunque ya ha llegado todo")
	}
}

func TestReadMissingTopics(t *testing.T) {
	broker := &mqtttest.Broker{
		Retained: map[string]string{"a": "uno", "denegado": "secreto"},
		Denied:   map[string]bool{"denegado": true},
	}
	s := dial(t, integrations.Config{BaseURL: broker.Start(t)})
	got, err := s.Read([]string{"a", "no-existe", "denegado"})
	if err != nil || len(got) != 1 || string(got["a"]) != "uno" {
		t.Fatalf("%q, %v", got, err)
	}
}

func TestReadTwice(t *testing.T) {
	broker := &mqtttest.Broker{Retained: map[string]string{"a": "uno", "b": "dos"}}
	s := dial(t, integrations.Config{BaseURL: broker.Start(t)})
	for topic, want := range map[string]string{"a": "uno", "b": "dos"} {
		got, err := s.Read([]string{topic})
		if err != nil || len(got) != 1 || string(got[topic]) != want {
			t.Fatalf("%s: %q, %v", topic, got, err)
		}
	}
}

func TestCredentials(t *testing.T) {
	broker := &mqtttest.Broker{Username: "lector", Password: " clave "}
	url := broker.Start(t)
	dial(t, integrations.Config{BaseURL: url, Username: "lector", Secret: " clave "})
	for name, cfg := range map[string]integrations.Config{
		"contraseña mala": {BaseURL: url, Username: "lector", Secret: "otra"},
		"sin usuario":     {BaseURL: url},
	} {
		if _, err := Dial(t.Context(), cfg); integrations.Code(err) != integrations.CodeUnauthorized {
			t.Errorf("%s: %v", name, err)
		}
	}
}

// listen arranca un servidor que no es MQTT.
func listen(t *testing.T, handle func(net.Conn)) string {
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
			go func() {
				defer conn.Close()
				handle(conn)
			}()
		}
	}()
	return "mqtt://" + ln.Addr().String()
}

func TestDialErrors(t *testing.T) {
	url := func(server *httptest.Server) string {
		t.Cleanup(server.Close)
		return "mqtt://" + strings.TrimPrefix(server.URL, "http://")
	}
	closed, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	closedURL := "mqtt://" + closed.Addr().String()
	closed.Close()
	read := func(conn net.Conn) { conn.Read(make([]byte, 1024)) }
	for name, c := range map[string]struct{ url, code string }{
		// Una web espera el final de la petición, que CONNECT no tiene: no contesta nunca.
		"HTTP": {url(httptest.NewServer(http.NotFoundHandler())), integrations.CodeTimeout},
		"responde otra cosa": {listen(t, func(conn net.Conn) {
			read(conn)
			io.WriteString(conn, "HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n")
		}), integrations.CodeBadResponse},
		"cierra":         {listen(t, read), integrations.CodeBadResponse},
		"no contesta":    {listen(t, func(conn net.Conn) { io.Copy(io.Discard, conn) }), integrations.CodeTimeout},
		"puerto cerrado": {closedURL, integrations.CodeUnreachable},
	} {
		ctx, cancel := context.WithTimeout(t.Context(), 300*time.Millisecond)
		_, err := Dial(ctx, integrations.Config{BaseURL: c.url})
		cancel()
		if got := integrations.Code(err); got != c.code {
			t.Errorf("%s: %s (%v)", name, got, err)
		}
	}
}

func TestOversizedPacket(t *testing.T) {
	url := listen(t, func(conn net.Conn) {
		conn.Read(make([]byte, 1024))
		conn.Write([]byte{0x20, 2, 0, 0})
		conn.Read(make([]byte, 1024))
		conn.Write([]byte{0x30, 0x80, 0x80, 0xc0, 0x04}) // anuncia 9 MiB
		io.Copy(io.Discard, conn)
	})
	_, err := dial(t, integrations.Config{BaseURL: url}).Read([]string{"a"})
	if integrations.Code(err) != integrations.CodeBadResponse {
		t.Fatal(err)
	}
}

// Publicar en el broker podría accionar un dispositivo: solo conectar,
// suscribirse y desconectar.
func TestOnlyReads(t *testing.T) {
	broker := &mqtttest.Broker{Retained: map[string]string{"a": "uno"}}
	s, err := Dial(t.Context(), integrations.Config{BaseURL: broker.Start(t)})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.Read([]string{"a"}); err != nil {
		t.Fatal(err)
	}
	s.Close()
	want := []byte{1, 8, 14}
	for end := time.Now().Add(2 * time.Second); len(broker.Packets()) < len(want) && time.Now().Before(end); {
		time.Sleep(5 * time.Millisecond)
	}
	if got := broker.Packets(); !bytes.Equal(got, want) {
		t.Fatalf("paquetes = %v", got)
	}
}

// Con el mismo identificador, el broker expulsaría a la otra conexión de Talaia.
func TestClientIDChanges(t *testing.T) {
	broker := &mqtttest.Broker{}
	cfg := integrations.Config{BaseURL: broker.Start(t)}
	dial(t, cfg)
	dial(t, cfg)
	ids := broker.ClientIDs()
	form := regexp.MustCompile(`^talaia-[0-9a-f]{8}$`)
	if len(ids) != 2 || ids[0] == ids[1] || !form.MatchString(ids[0]) || !form.MatchString(ids[1]) {
		t.Fatalf("identificadores = %q", ids)
	}
}
