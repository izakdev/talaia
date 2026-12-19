package zigbee2mqtt

import (
	"testing"

	"github.com/izakdev/talaia/internal/integrations"
	st "github.com/izakdev/talaia/internal/integrations/statetest"
)

func TestState(t *testing.T) {
	warn := func(key string) integrations.State {
		return integrations.State{Tone: integrations.ToneWarn, Key: "zigbee2mqtt.state." + key}
	}
	offline := warn("offline")
	offline.Params = map[string]any{"n": 2}
	all := Data{Running: true, Stale: true, DevicesOffline: 2, PermitJoin: true, RestartRequired: true}
	st.Run(t, []st.Case{
		st.C("detenido gana a todo", Data{Stale: true, DevicesOffline: 2, PermitJoin: true, RestartRequired: true},
			integrations.State{Tone: integrations.ToneBad, Key: "zigbee2mqtt.state.stopped"}),
		st.C("datos antiguos gana a dispositivos", all, warn("stale")),
		st.C("dispositivos gana a red abierta", Data{Running: true, DevicesOffline: 2, PermitJoin: true, RestartRequired: true}, offline),
		st.C("red abierta gana a reinicio", Data{Running: true, PermitJoin: true, RestartRequired: true}, warn("permitJoin")),
		st.C("reinicio pendiente", Data{Running: true, RestartRequired: true}, warn("restart")),
		st.C("en línea", Data{Running: true, DevicesTotal: 4, DevicesOnline: ptr(4)},
			integrations.State{Tone: integrations.ToneGood, Key: "zigbee2mqtt.state.online"}),
		st.C("en línea sin disponibilidad", Data{Running: true, DevicesTotal: 4},
			integrations.State{Tone: integrations.ToneGood, Key: "zigbee2mqtt.state.online"}),
	})
}
