package mosquitto

import (
	"testing"

	"github.com/izakdev/talaia/internal/integrations"
	st "github.com/izakdev/talaia/internal/integrations/statetest"
)

func TestState(t *testing.T) {
	up := integrations.State{Tone: integrations.ToneGood, Key: "mosquitto.state.up"}
	st.Run(t, []st.Case{
		st.C("con datos", Data{Version: "2.1.4"}, up),
		st.C("sin estadísticas", Data{Limited: true}, up),
	})
}
