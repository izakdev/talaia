package mosquitto

import "github.com/izakdev/talaia/internal/integrations"

// State devuelve el estado del broker para el panel y los avisos: si acepta la
// conexión, funciona. Si no, Collect falla y el bloque sale en rojo.
func (d Data) State() integrations.State {
	return integrations.State{Tone: integrations.ToneGood, Key: "mosquitto.state.up"}
}
