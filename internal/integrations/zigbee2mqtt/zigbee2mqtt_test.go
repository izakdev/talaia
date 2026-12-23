package zigbee2mqtt

import (
	"encoding/json"
	"fmt"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/izakdev/talaia/internal/integrations"
	"github.com/izakdev/talaia/internal/integrations/mqtt/mqtttest"
)

var now = time.Date(2026, 12, 18, 12, 0, 0, 0, time.UTC)

func ieee(n int) string { return fmt.Sprintf("0x00124b00000000%02d", n) }

// device es una entrada de bridge/devices con la forma de un Zigbee2MQTT 2.6.0.
type device struct {
	name     string
	kind     string
	disabled bool
	state    string // availability retenida; vacía si no hay mensaje
}

// fixture describe un Zigbee2MQTT simulado.
type fixture struct {
	base         string
	state        string // vacío: no se publica bridge/state
	availability any    // config.availability; nil: no aparece
	options      map[string]map[string]any
	devices      []device
	health       bool
	healthAge    time.Duration
	interval     any
	extra        map[string]string
}

func standard() fixture {
	return fixture{
		state:        `{"state":"online"}`,
		availability: map[string]any{"enabled": true, "active": map[string]any{"timeout": 10}},
		devices: []device{
			{name: "Coordinator", kind: "Coordinator"},
			{name: "enchufe-salon", kind: "Router", state: "online"},
			{name: "sensor-bano", kind: "EndDevice", state: "online"},
			{name: "bombilla-pasillo", kind: "Router", state: "online"},
			{name: "sensor-terraza", kind: "EndDevice", state: "offline"},
		},
		health:    true,
		healthAge: time.Minute,
		interval:  10,
	}
}

func (f fixture) retained() map[string]string {
	base := f.base
	if base == "" {
		base = "zigbee2mqtt"
	}
	out := map[string]string{}
	if f.state != "" {
		out[base+"/bridge/state"] = f.state
	}
	devices := []map[string]any{}
	cfgDevices := map[string]any{}
	for i, d := range f.devices {
		devices = append(devices, map[string]any{
			"ieee_address": ieee(i), "friendly_name": d.name, "type": d.kind, "disabled": d.disabled,
			"network_address": 1000 + i, "supported": true,
		})
		cfgDevices[ieee(i)] = map[string]any{"friendly_name": d.name}
		if d.state != "" {
			out[base+"/"+d.name+"/availability"] = `{"state":"` + d.state + `"}`
		}
	}
	for id, opts := range f.options {
		entry := cfgDevices[id].(map[string]any)
		for k, v := range opts {
			entry[k] = v
		}
	}
	// Restos de un dispositivo eliminado, como en la instalación real.
	cfgDevices["0x00124b0000000099"] = map[string]any{"friendly_name": "eliminado-hace-tiempo"}
	config := map[string]any{
		"devices": cfgDevices,
		"mqtt":    map[string]any{"server": "mqtt://192.0.2.7", "user": "lector-simulado"},
		"health":  map[string]any{"interval": f.interval},
	}
	if f.availability != nil {
		config["availability"] = f.availability
	}
	info, _ := json.Marshal(map[string]any{
		"version": "2.6.0", "commit": "abc1234", "permit_join": false, "restart_required": false,
		"network":     map[string]any{"pan_id": 6754, "extended_pan_id": "0xdddddddddddddddd", "channel": 11},
		"coordinator": map[string]any{"ieee_address": ieee(0), "type": "zStack3x0"},
		"config":      config,
	})
	out[base+"/bridge/info"] = string(info)
	list, _ := json.Marshal(devices)
	out[base+"/bridge/devices"] = string(list)
	if f.health {
		health, _ := json.Marshal(map[string]any{
			"response_time": now.Add(-f.healthAge).UnixMilli(),
			"process":       map[string]any{"uptime_sec": 3600, "memory_used_mb": 120.4, "memory_percent": 3.1},
			"devices":       map[string]any{ieee(1): map[string]any{"messages": 4}},
		})
		out[base+"/bridge/health"] = string(health)
	}
	out[base+"/grupo-salon/availability"] = `{"state":"offline"}`
	out[base+"/eliminado-hace-tiempo/availability"] = `{"state":"offline"}`
	for k, v := range f.extra {
		out[k] = v
	}
	return out
}

func run(t *testing.T, f fixture, path string) (Data, *mqtttest.Broker, error) {
	t.Helper()
	broker := &mqtttest.Broker{Retained: f.retained()}
	c := &client{cfg: integrations.Config{BaseURL: broker.Start(t) + path}, now: func() time.Time { return now }}
	data, err := c.Collect(t.Context())
	if err != nil {
		return Data{}, broker, err
	}
	return data.(Data), broker, nil
}

func collect(t *testing.T, f fixture) (Data, *mqtttest.Broker) {
	t.Helper()
	data, broker, err := run(t, f, "")
	if err != nil {
		t.Fatal(err)
	}
	return data, broker
}

// packets espera a que el broker anote el DISCONNECT, que llega tras Collect.
func packets(broker *mqtttest.Broker, want []byte) []byte {
	for end := time.Now().Add(2 * time.Second); len(broker.Packets()) < len(want) && time.Now().Before(end); {
		time.Sleep(5 * time.Millisecond)
	}
	return broker.Packets()
}

func ptr[T any](v T) *T { return &v }

func TestTarget(t *testing.T) {
	for url, want := range map[string]string{
		"mqtt://a":             "zigbee2mqtt",
		"mqtt://a/":            "zigbee2mqtt",
		"mqtt://a/casa/z2m":    "casa/z2m",
		"mqtt://a/casa/z2m/":   "casa/z2m",
		"mqtts://a:8884/z2m-2": "z2m-2",
	} {
		if _, base, err := Target(url); err != nil || base != want {
			t.Errorf("%s: %q, %v", url, base, err)
		}
	}
	for _, url := range []string{"mqtt://a/z+", "mqtt://a/z#", "mqtt://a/$z", "mqtt://a/a//b", "mqtt://a/ z", "mqtt://a//z2m", "mqtt://a//", "mqtt://a/z%00", "mqtt://a/z%0A", "mqtt://a/z%7F", "http://a", "mqtt://"} {
		if _, _, err := Target(url); err == nil {
			t.Errorf("%s: debía fallar", url)
		}
	}
}

func TestCollect(t *testing.T) {
	got, _ := collect(t, standard())
	want := Data{Version: "2.6.0", Running: true, DevicesTotal: 4, DevicesOnline: ptr(3), DevicesOffline: 1, UptimeSeconds: ptr(3600), MemoryMB: ptr(120.4)}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("%+v", got)
	}
	if len(got.Notes()) != 0 {
		t.Fatalf("notas = %v", got.Notes())
	}
}

// No cuentan los desactivados, los excluidos ni los grupos y restos con availability retenido.
func TestCollectExcluded(t *testing.T) {
	f := standard()
	f.devices = append(f.devices,
		device{name: "apagado", kind: "Router", disabled: true, state: "offline"},
		device{name: "ignorado", kind: "Router", state: "offline"},
		device{name: "apagado-en-config", kind: "Router", state: "offline"},
	)
	f.options = map[string]map[string]any{ieee(6): {"availability": false}, ieee(7): {"disabled": true}}
	got, broker := collect(t, f)
	if got.DevicesTotal != 4 || *got.DevicesOnline != 3 || got.DevicesOffline != 1 {
		t.Fatalf("%+v", got)
	}
	for _, topic := range broker.Topics() {
		for _, skip := range []string{"apagado", "ignorado", "grupo-salon", "eliminado", "Coordinator"} {
			if strings.Contains(topic, skip) {
				t.Errorf("se suscribe a %s", topic)
			}
		}
	}
}

func TestCollectSlashName(t *testing.T) {
	f := standard()
	f.devices = append(f.devices, device{name: "luz/cocina", kind: "Router", state: "offline"})
	got, _ := collect(t, f)
	if got.DevicesTotal != 5 || got.DevicesOffline != 2 {
		t.Fatalf("%+v", got)
	}
}

func TestCollectSkipsWildcardNames(t *testing.T) {
	f := standard()
	f.devices = append(f.devices, device{name: "a+b", kind: "Router", state: "offline"}, device{name: "c#", kind: "Router"})
	got, broker := collect(t, f)
	if got.DevicesTotal != 4 || got.DevicesOffline != 1 {
		t.Fatalf("%+v", got)
	}
	for _, topic := range broker.Topics() {
		if strings.ContainsAny(topic, "+#") {
			t.Errorf("se suscribe a %s", topic)
		}
	}
	if !slices.Equal(packets(broker, []byte{1, 8, 8, 14}), []byte{1, 8, 8, 14}) {
		t.Fatalf("paquetes %v", broker.Packets())
	}
}

// Un vigilado sin mensaje de disponibilidad no cuenta como caído.
func TestCollectMissingAvailability(t *testing.T) {
	f := standard()
	f.devices = []device{{name: "Coordinator", kind: "Coordinator"}, {name: "a", kind: "Router", state: "online"}, {name: "b", kind: "Router"}}
	got, _ := collect(t, f)
	if got.DevicesTotal != 2 || *got.DevicesOnline != 1 || got.DevicesOffline != 0 {
		t.Fatalf("%+v", got)
	}
}

func TestCollectPerDeviceAvailability(t *testing.T) {
	f := standard()
	f.availability = map[string]any{"enabled": false}
	f.options = map[string]map[string]any{ieee(4): {"availability": map[string]any{"timeout": 3}}, ieee(2): {"availability": true}}
	got, broker := collect(t, f)
	// El total es el de los vigilados: «1/2», no «1/4».
	if got.DevicesTotal != 2 || *got.DevicesOnline != 1 || got.DevicesOffline != 1 {
		t.Fatalf("%+v", got)
	}
	var read []string
	for _, topic := range broker.Topics() {
		if strings.HasSuffix(topic, "/availability") {
			read = append(read, topic)
		}
	}
	slices.Sort(read)
	if !slices.Equal(read, []string{"zigbee2mqtt/sensor-bano/availability", "zigbee2mqtt/sensor-terraza/availability"}) {
		t.Fatalf("lee %v", read)
	}
}

func TestCollectNoAvailability(t *testing.T) {
	f := standard()
	f.availability = nil
	got, broker := collect(t, f)
	if got.DevicesTotal != 4 || got.DevicesOnline != nil || got.DevicesOffline != 0 {
		t.Fatalf("%+v", got)
	}
	if !slices.Equal(packets(broker, []byte{1, 8, 14}), []byte{1, 8, 14}) {
		t.Fatalf("paquetes %v", broker.Packets())
	}
	if !reflect.DeepEqual(got.Notes(), []string{NoteNoAvailability}) {
		t.Fatalf("notas %v", got.Notes())
	}
}

func TestCollectPlainState(t *testing.T) {
	f := standard()
	f.state = "online"
	if got, _ := collect(t, f); !got.Running || got.DevicesTotal != 4 {
		t.Fatalf("%+v", got)
	}
	f.state = `{"state":"quizá"}`
	if _, _, err := run(t, f, ""); integrations.Code(err) != integrations.CodeBadResponse {
		t.Fatalf("estado desconocido: %v", err)
	}
}

func TestCollectStopped(t *testing.T) {
	f := standard()
	f.state = `{"state":"offline"}`
	got, broker := collect(t, f)
	if !reflect.DeepEqual(got, Data{Version: "2.6.0"}) {
		t.Fatalf("%+v", got)
	}
	if !slices.Equal(packets(broker, []byte{1, 8, 14}), []byte{1, 8, 14}) {
		t.Fatalf("paquetes %v", broker.Packets())
	}
	if len(got.Notes()) != 0 {
		t.Fatalf("notas %v", got.Notes())
	}
}

func TestCollectStale(t *testing.T) {
	for _, c := range []struct {
		age      time.Duration
		interval any
		want     bool
	}{
		{31 * time.Minute, 10, true},
		{29 * time.Minute, 10, false},
		{31 * time.Minute, nil, true}, // sin intervalo, 10 minutos
		{16 * time.Minute, 5, true},
	} {
		f := standard()
		f.healthAge, f.interval = c.age, c.interval
		if got, _ := collect(t, f); got.Stale != c.want {
			t.Errorf("%v con intervalo %v: %v", c.age, c.interval, got.Stale)
		}
	}
	f := standard()
	f.health = false
	if got, _ := collect(t, f); got.Stale || got.UptimeSeconds != nil || got.MemoryMB != nil {
		t.Fatalf("sin health: %+v", got)
	}
}

func TestCollectBadHealthValues(t *testing.T) {
	f := standard()
	f.extra = map[string]string{"zigbee2mqtt/bridge/health": `{"response_time":"ayer","process":{"uptime_sec":-5,"memory_used_mb":"mucha"}}`}
	if got, _ := collect(t, f); got.Stale || got.UptimeSeconds != nil || got.MemoryMB != nil {
		t.Fatalf("%+v", got)
	}
}

func TestCollectNotFound(t *testing.T) {
	f := standard()
	f.state = ""
	if _, _, err := run(t, f, ""); integrations.Code(err) != CodeNotFound {
		t.Fatalf("sin bridge/state: %v", err)
	}
	if _, _, err := run(t, standard(), "/otra-base"); integrations.Code(err) != CodeNotFound {
		t.Fatalf("otro topic base: %v", err)
	}
	f = standard()
	f.base = "casa/z2m"
	if got, _, err := run(t, f, "/casa/z2m"); err != nil || got.DevicesTotal != 4 {
		t.Fatalf("topic base propio: %+v, %v", got, err)
	}
}

func TestZigbee2MQTTDataHidesNames(t *testing.T) {
	f := standard()
	f.devices = append(f.devices, device{name: "luz/cocina", kind: "Router", state: "offline"})
	broker := &mqtttest.Broker{Username: "lector-simulado", Password: "clave-simulada", Retained: f.retained()}
	url := broker.Start(t)
	c := &client{cfg: integrations.Config{BaseURL: url, Username: "lector-simulado", Secret: "clave-simulada"}, now: func() time.Time { return now }}
	data, err := c.Collect(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	body, _ := json.Marshal(data)
	leaks := []string{"mqtt://", strings.TrimPrefix(url, "mqtt://"), "192.0.2", "lector", "clave", "0x00124b", "6754", "dddd", "abc1234"}
	for _, d := range f.devices {
		leaks = append(leaks, d.name)
	}
	for _, leak := range leaks {
		if strings.Contains(string(body), leak) {
			t.Errorf("aparece %q en %s", leak, body)
		}
	}
	// Un error tampoco lleva nombres ni tópicos.
	f.state = `{"state":"quizá"}`
	_, _, err = run(t, f, "")
	for _, leak := range append(leaks, "zigbee2mqtt/") {
		if err != nil && strings.Contains(err.Error(), leak) {
			t.Errorf("el error lleva %q: %v", leak, err)
		}
	}
}

func TestOnlyReads(t *testing.T) {
	_, broker := collect(t, standard())
	if !slices.Equal(packets(broker, []byte{1, 8, 8, 14}), []byte{1, 8, 8, 14}) {
		t.Fatalf("paquetes %v", broker.Packets())
	}
}

func TestErrors(t *testing.T) {
	broker := &mqtttest.Broker{Username: "lector-simulado", Password: "clave-simulada"}
	_, err := New(integrations.Config{BaseURL: broker.Start(t), Username: "lector-simulado", Secret: "otra"}).Collect(t.Context())
	if integrations.Code(err) != integrations.CodeUnauthorized {
		t.Fatalf("%v", err)
	}
}

func TestVersionClipped(t *testing.T) {
	f := standard()
	r := f.retained()
	var info map[string]any
	json.Unmarshal([]byte(r["zigbee2mqtt/bridge/info"]), &info)
	info["version"] = strings.Repeat("9", 300)
	b, _ := json.Marshal(info)
	f.extra = map[string]string{"zigbee2mqtt/bridge/info": string(b)}
	if got, _ := collect(t, f); len(got.Version) != 128 {
		t.Fatalf("versión de %d caracteres", len(got.Version))
	}
}

// Zigbee2MQTT 1.x publica availability como booleano o como objeto sin enabled.
func TestCollectLegacyAvailability(t *testing.T) {
	for _, availability := range []any{true, map[string]any{"active": map[string]any{"timeout": 10}}} {
		f := standard()
		f.availability = availability
		got, _ := collect(t, f)
		if got.DevicesTotal != 4 || got.DevicesOnline == nil || *got.DevicesOnline != 3 {
			t.Errorf("%v: %+v", availability, got)
		}
	}
	f := standard()
	f.availability = false
	if got, _ := collect(t, f); got.DevicesOnline != nil || got.DevicesTotal != 4 {
		t.Errorf("false: %+v", got)
	}
}

// Si el usuario no puede leer ninguna disponibilidad, no es un verde «0/4».
func TestCollectAvailabilityUnreadable(t *testing.T) {
	f := standard()
	broker := &mqtttest.Broker{Retained: f.retained(), Denied: map[string]bool{}}
	for _, d := range f.devices {
		broker.Denied["zigbee2mqtt/"+d.name+"/availability"] = true
	}
	c := &client{cfg: integrations.Config{BaseURL: broker.Start(t)}, now: func() time.Time { return now }}
	data, err := c.Collect(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	got := data.(Data)
	if got.DevicesTotal != 4 || got.DevicesOnline != nil || !reflect.DeepEqual(got.Notes(), []string{NoteNoAvailability}) {
		t.Fatalf("%+v, notas %v", got, got.Notes())
	}
}

// Sin nada que vigilar no falta la disponibilidad: es un «0/0», sin nota.
func TestCollectNothingToWatch(t *testing.T) {
	onlyCoordinator := standard()
	onlyCoordinator.devices = onlyCoordinator.devices[:1]
	excluded := standard()
	excluded.devices = excluded.devices[:2]
	excluded.options = map[string]map[string]any{ieee(1): {"availability": false}}
	for name, f := range map[string]fixture{"solo coordinador": onlyCoordinator, "todos excluidos": excluded} {
		got, _ := collect(t, f)
		if got.DevicesTotal != 0 || got.DevicesOnline == nil || *got.DevicesOnline != 0 || len(got.Notes()) != 0 {
			t.Errorf("%s: %+v, notas %v", name, got, got.Notes())
		}
	}
}
