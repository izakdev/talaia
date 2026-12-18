package zigbee2mqtt

import "github.com/izakdev/talaia/internal/integrations"

// State devuelve el estado del puente para el panel y los avisos. Gana el
// primero que se cumple, en el orden del diseño.
func (d Data) State() integrations.State {
	key := func(name string) string { return "zigbee2mqtt.state." + name }
	switch {
	case !d.Running:
		return integrations.State{Tone: integrations.ToneBad, Key: key("stopped")}
	case d.Stale:
		return integrations.State{Tone: integrations.ToneWarn, Key: key("stale")}
	case d.DevicesOffline > 0:
		return integrations.State{Tone: integrations.ToneWarn, Key: key("offline"), Params: map[string]any{"n": d.DevicesOffline}}
	case d.PermitJoin:
		return integrations.State{Tone: integrations.ToneWarn, Key: key("permitJoin")}
	case d.RestartRequired:
		return integrations.State{Tone: integrations.ToneWarn, Key: key("restart")}
	}
	return integrations.State{Tone: integrations.ToneGood, Key: key("online")}
}
