package mosquitto

import (
	"encoding/json"
	"net"
	"reflect"
	"strings"
	"testing"

	"github.com/izakdev/talaia/internal/integrations"
	"github.com/izakdev/talaia/internal/integrations/mqtt/mqtttest"
)

// Forma tomada de un Mosquitto 2.1.4 real.
func stats() map[string]string {
	return map[string]string{
		"$SYS/broker/version":                     "mosquitto version 2.1.4",
		"$SYS/broker/uptime":                      "3149 seconds",
		"$SYS/broker/clients/connected":           "3",
		"$SYS/broker/load/messages/received/1min": "6.19",
	}
}

func collect(t *testing.T, retained map[string]string) Data {
	t.Helper()
	broker := &mqtttest.Broker{Retained: retained}
	data, err := New(integrations.Config{BaseURL: broker.Start(t)}).Collect(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	return data.(Data)
}

func ptr[T any](v T) *T { return &v }

func TestCollect(t *testing.T) {
	want := Data{Version: "2.1.4", ClientsConnected: ptr(3), MessagesPerMinute: ptr(6.19), UptimeSeconds: ptr(3149)}
	got := collect(t, stats())
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("%+v", got)
	}
	if len(got.Notes()) != 0 {
		t.Fatalf("notas = %v", got.Notes())
	}
}

// Sin permiso para $SYS, el broker funciona igual: el dato que falta se avisa.
func TestCollectWithoutStats(t *testing.T) {
	got := collect(t, nil)
	if !reflect.DeepEqual(got, Data{Limited: true}) || !reflect.DeepEqual(got.Notes(), []string{"mosquitto_no_stats"}) {
		t.Fatalf("%+v, notas %v", got, got.Notes())
	}
}

func TestCollectSkipsBadValues(t *testing.T) {
	for _, bad := range []string{"", "nan", "inf", "-1", "muchos"} {
		values := stats()
		values["$SYS/broker/clients/connected"] = bad
		values["$SYS/broker/load/messages/received/1min"] = bad
		values["$SYS/broker/uptime"] = bad
		if got := collect(t, values); !reflect.DeepEqual(got, Data{Version: "2.1.4"}) {
			t.Errorf("%q: %+v", bad, got)
		}
	}
}

func TestMosquittoDataHidesConnection(t *testing.T) {
	broker := &mqtttest.Broker{Username: "lector-simulado", Password: "clave-simulada", Retained: stats()}
	url := broker.Start(t)
	data, err := New(integrations.Config{BaseURL: url, Username: "lector-simulado", Secret: "clave-simulada"}).Collect(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	body, err := json.Marshal(data)
	if err != nil {
		t.Fatal(err)
	}
	for _, leak := range []string{"mqtt://", strings.TrimPrefix(url, "mqtt://"), "127.0.0.1", "lector", "clave", "talaia-"} {
		if strings.Contains(string(body), leak) {
			t.Errorf("aparece %q en %s", leak, body)
		}
	}
}

func TestMosquittoErrors(t *testing.T) {
	broker := &mqtttest.Broker{Username: "lector-simulado", Password: "clave-simulada"}
	stopped, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	stoppedURL := "mqtt://" + stopped.Addr().String()
	stopped.Close()
	for want, cfg := range map[string]integrations.Config{
		integrations.CodeUnauthorized: {BaseURL: broker.Start(t), Username: "lector-simulado", Secret: "otra"},
		integrations.CodeUnreachable:  {BaseURL: stoppedURL},
	} {
		if _, err := New(cfg).Collect(t.Context()); integrations.Code(err) != want {
			t.Errorf("%s: %v", want, err)
		}
	}
}

func TestMosquittoTarget(t *testing.T) {
	if a, err := Target("mqtts://192.0.2.40"); err != nil || a.Port != 8883 || !a.TLS {
		t.Fatalf("%+v, %v", a, err)
	}
	if _, err := Target("mqtt://192.0.2.40/ruta"); err == nil {
		t.Fatal("una ruta no tiene sentido en Mosquitto")
	}
}

// Si llegan los tópicos pero ningún valor sirve, tampoco hay estadísticas.
func TestCollectOnlyBadValues(t *testing.T) {
	values := stats()
	for topic := range values {
		values[topic] = ""
	}
	if got := collect(t, values); !reflect.DeepEqual(got, Data{Limited: true}) {
		t.Fatalf("%+v", got)
	}
}
