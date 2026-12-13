package opnsense

import (
	"context"
	"encoding/json"
	"strings"
	"testing"

	"github.com/izakdev/talaia/internal/integrations"
)

// Forma tomada de un OPNsense 26.7 real (un servidor con un cliente
// conectado). Los demás casos siguen el código de ServiceController.php y
// ovpn_status.py: un servidor sin clientes, una instancia activada que no
// está en marcha (fila con los campos a null) y dos instancias cliente. Datos
// inventados.
const openVPNBody = `{"total":6,"rowCount":6,"current":1,"rows":[
	{"socket":"/var/etc/openvpn/instance-11111111-aaaa.sock","status":"ok","type":"server",
	 "id":"11111111-aaaa_udp4:198.51.100.7:50721","service_id":null,"description":"Oficina",
	 "common_name":"movil-de-ana","real_address":"udp4:198.51.100.7:50721","virtual_address":"10.9.0.2",
	 "virtual_ipv6_address":"","bytes_received":"7047","bytes_sent":"6923",
	 "connected_since":"2026-12-13 21:01:57","connected_since__time_t_":"1797192117","username":"ana",
	 "client_id":"457","peer_id":"1","data_channel_cipher":"AES-256-GCM","is_client":true,"timestamp":null},
	{"socket":"/var/etc/openvpn/instance-11111111-aaaa.sock","status":"ok","type":"server",
	 "id":"11111111-aaaa_udp4:198.51.100.8:40000","service_id":null,"description":"Oficina",
	 "common_name":"portatil","real_address":"udp4:198.51.100.8:40000","virtual_address":"10.9.0.3",
	 "virtual_ipv6_address":"","bytes_received":"1000","bytes_sent":"77",
	 "connected_since":"2026-12-13 20:00:00","connected_since__time_t_":"1797188400","username":"portatil",
	 "client_id":"458","peer_id":"2","data_channel_cipher":"AES-256-GCM","is_client":true,"timestamp":null},
	{"socket":"/var/etc/openvpn/instance-22222222-bbbb.sock","status":"ok","type":"server",
	 "id":"22222222-bbbb","service_id":null,"description":"Casa","common_name":null,"real_address":null,
	 "virtual_address":null,"virtual_ipv6_address":null,"bytes_received":null,"bytes_sent":null,
	 "connected_since":null,"connected_since__time_t_":null,"username":null,"client_id":null,"peer_id":null,
	 "data_channel_cipher":null,"is_client":null,"timestamp":null},
	{"socket":null,"status":null,"type":"server","id":"33333333-cccc","service_id":"openvpn/33333333-cccc",
	 "description":"Antiguo","common_name":null,"real_address":null,"virtual_address":null,
	 "virtual_ipv6_address":null,"bytes_received":null,"bytes_sent":null,"connected_since":null,
	 "connected_since__time_t_":null,"username":null,"client_id":null,"peer_id":null,
	 "data_channel_cipher":null,"is_client":null,"timestamp":null},
	{"socket":"/var/etc/openvpn/instance-44444444-dddd.sock","status":"connected","type":"client",
	 "id":"44444444-dddd","service_id":null,"description":"Sede","common_name":null,
	 "real_address":"203.0.113.5","virtual_address":"10.10.0.6","virtual_ipv6_address":null,
	 "bytes_received":"5000","bytes_sent":"4000","connected_since":"2026-12-13 19:00:00",
	 "connected_since__time_t_":null,"username":null,"client_id":null,"peer_id":null,
	 "data_channel_cipher":null,"is_client":null,"timestamp":1797184800},
	{"socket":"/var/etc/openvpn/instance-55555555-eeee.sock","status":"failed","type":"client",
	 "id":"55555555-eeee","service_id":null,"description":"","common_name":null,"real_address":null,
	 "virtual_address":null,"virtual_ipv6_address":null,"bytes_received":null,"bytes_sent":null,
	 "connected_since":null,"connected_since__time_t_":null,"username":null,"client_id":null,"peer_id":null,
	 "data_channel_cipher":null,"is_client":null,"timestamp":null}]}`

func withOptions(cfg integrations.Config, options ...string) integrations.Config {
	cfg.Options = map[string]bool{}
	for _, option := range options {
		cfg.Options[option] = true
	}
	return cfg
}

func TestOpenVPNIsOptional(t *testing.T) {
	got, err := New(config(server(t, map[string]string{pathOpenVPN: openVPNBody}))).Collect(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if d := got.(Data); d.OpenVPN != nil {
		t.Fatalf("sin la opción no se consulta OpenVPN: %+v", d.OpenVPN)
	}
	// Sin la opción, que falte el privilegio de OpenVPN no limita los datos.
	got, err = New(config(server(t, nil, pathOpenVPN))).Collect(context.Background())
	if err != nil || len(got.(Data).Notes()) != 0 {
		t.Fatalf("avisos sin la opción: %v %v", err, got.(Data).Notes())
	}
}

func TestCollectOpenVPN(t *testing.T) {
	ts := server(t, map[string]string{pathOpenVPN: openVPNBody})
	got, err := New(withOptions(config(ts), OptionShowOpenVPN)).Collect(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	d := got.(Data)
	if d.WireGuard != nil {
		t.Fatalf("sin su opción no se consulta WireGuard: %+v", d.WireGuard)
	}
	if d.OpenVPN == nil || len(d.OpenVPN.Instances) != 5 {
		t.Fatalf("instancias incorrectas: %+v", d.OpenVPN)
	}
	want := []OpenVPNInstance{
		{Name: "Oficina", Role: OpenVPNServer, Up: true, ConnectedClients: 2, ReceivedBytes: 8047, SentBytes: 7000},
		{Name: "Casa", Role: OpenVPNServer, Up: true},
		{Name: "Antiguo", Role: OpenVPNServer, Up: false},
		{Name: "Sede", Role: OpenVPNClient, Up: true, ReceivedBytes: 5000, SentBytes: 4000},
		{Name: "", Role: OpenVPNClient, Up: false},
	}
	for i := range want {
		if d.OpenVPN.Instances[i] != want[i] {
			t.Errorf("instancia %d:\n got %+v\nwant %+v", i, d.OpenVPN.Instances[i], want[i])
		}
	}
}

func TestOpenVPNDataHidesClients(t *testing.T) {
	ts := server(t, map[string]string{pathOpenVPN: openVPNBody})
	got, err := New(withOptions(config(ts), OptionShowOpenVPN)).Collect(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	body, _ := json.Marshal(got)
	for _, leak := range []string{"movil-de-ana", "portatil", `"ana"`, "198.51.100", "203.0.113", "10.9.0", "10.10.0",
		"50721", "11111111", "socket", ".sock", "AES-256", "457"} {
		if strings.Contains(string(body), leak) {
			t.Errorf("los datos públicos incluyen %q: %s", leak, body)
		}
	}
}

func TestOpenVPNAndWireGuardTogether(t *testing.T) {
	ts := server(t, map[string]string{pathOpenVPN: openVPNBody, pathWireGuard: wireGuardBody})
	got, err := New(withOptions(config(ts), OptionShowOpenVPN, OptionShowWireGuard)).Collect(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	if d := got.(Data); d.OpenVPN == nil || d.WireGuard == nil {
		t.Fatalf("con las dos opciones salen las dos VPN: %+v %+v", d.OpenVPN, d.WireGuard)
	}
}

func TestOpenVPNWithoutPrivilege(t *testing.T) {
	ts := server(t, map[string]string{pathWireGuard: wireGuardBody}, pathOpenVPN)
	got, err := New(withOptions(config(ts), OptionShowOpenVPN, OptionShowWireGuard)).Collect(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	d := got.(Data)
	if d.OpenVPN != nil || d.WireGuard == nil || len(d.Notes()) != 1 || d.Notes()[0] != NoteLimitedPrivileges {
		t.Fatalf("sin privilegio de OpenVPN: %+v %+v %v", d.OpenVPN, d.WireGuard, d.Notes())
	}
}

func TestOpenVPNEmptyAndForeign(t *testing.T) {
	ts := server(t, map[string]string{pathOpenVPN: `{"total":0,"rowCount":0,"current":1,"rows":[]}`})
	got, err := New(withOptions(config(ts), OptionShowOpenVPN)).Collect(context.Background())
	if err != nil {
		t.Fatal(err)
	}
	body, _ := json.Marshal(got)
	if !strings.Contains(string(body), `"openvpn":{"instances":[]}`) {
		t.Fatalf("sin instancias debe ser una lista vacía: %s", body)
	}
	for _, foreign := range []string{`{"ok":true}`, `{"rows":[{"type":"server","bytes_received":"mucho"}]}`} {
		ts := server(t, map[string]string{pathOpenVPN: foreign})
		_, err = New(withOptions(config(ts), OptionShowOpenVPN)).Collect(context.Background())
		if integrations.Code(err) != integrations.CodeBadResponse {
			t.Errorf("respuesta ajena %s: %v", foreign, err)
		}
	}
}
