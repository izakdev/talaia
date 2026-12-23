package mqtttest

import (
	"io"
	"net"
	"strings"
	"testing"
	"time"
)

// Unos datos que no son MQTT cierran la conexión sin tumbar las pruebas.
func TestBrokerIgnoresGarbage(t *testing.T) {
	url := (&Broker{}).Start(t)
	for name, data := range map[string]string{
		"CONNECT vacío":         "\x10\x00",
		"CONNECT cortado":       "\x10\x06\x00\x04MQTT",
		"identificador cortado": "\x10\x0c\x00\x04MQTT\x04\x02\x00\x1e\x00\x09",
		"usuario que falta":     "\x10\x0c\x00\x04MQTT\x04\x82\x00\x1e\x00\x00",
		"SUBSCRIBE vacío":       "\x82\x00",
		"SUBSCRIBE sin QoS":     "\x82\x05\x00\x01\x00\x01a",
		"SUBSCRIBE mal cortado": "\x82\x04\x00\x01\x00\x09",
	} {
		conn, err := net.Dial("tcp", strings.TrimPrefix(url, "mqtt://"))
		if err != nil {
			t.Fatal(err)
		}
		conn.SetDeadline(time.Now().Add(2 * time.Second))
		io.WriteString(conn, data)
		if got, err := io.ReadAll(conn); err != nil || len(got) != 0 {
			t.Errorf("%s: %q, %v", name, got, err)
		}
		conn.Close()
	}
}
