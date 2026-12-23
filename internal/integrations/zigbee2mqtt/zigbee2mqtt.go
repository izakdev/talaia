// Package zigbee2mqtt lee por MQTT el estado de un puente Zigbee2MQTT y cuántos
// de sus dispositivos responden. Referencia:
// https://www.zigbee2mqtt.io/guide/usage/mqtt_topics_and_messages.html
package zigbee2mqtt

import (
	"context"
	"encoding/json"
	"errors"
	"math"
	"strings"
	"time"
	"unicode"

	"github.com/izakdev/talaia/internal/integrations"
	"github.com/izakdev/talaia/internal/integrations/mqtt"
)

const (
	// CodeNotFound: el broker responde, pero no publica Zigbee2MQTT en ese topic base.
	CodeNotFound = "z2m_not_found"
	// NoteNoAvailability avisa de que Zigbee2MQTT no sigue la disponibilidad de ningún dispositivo.
	NoteNoAvailability = "z2m_no_availability"
	// DefaultBase es el topic base si la dirección no indica otro.
	DefaultBase = "zigbee2mqtt"
)

// maxText recorta los textos publicados.
const maxText = 128

// defaultHealthInterval es el de Zigbee2MQTT, en minutos, si no publica el suyo.
const defaultHealthInterval = 10

// Data es la información pública del puente: solo recuentos, estados, tiempos,
// memoria y versión. Nunca nombres ni direcciones de dispositivos.
type Data struct {
	Version string `json:"version"`
	// Running: bridge/state es online.
	Running bool `json:"running"`
	// DevicesTotal cuenta los dispositivos vigilados.
	DevicesTotal int `json:"devices_total"`
	// DevicesOnline es nil si hay dispositivos, pero no llega la disponibilidad de ninguno.
	DevicesOnline   *int     `json:"devices_online"`
	DevicesOffline  int      `json:"devices_offline"`
	PermitJoin      bool     `json:"permit_join"`
	RestartRequired bool     `json:"restart_required"`
	Stale           bool     `json:"stale"`
	UptimeSeconds   *int     `json:"uptime_seconds"`
	MemoryMB        *float64 `json:"memory_mb"`
}

// Notes devuelve los avisos que no impiden mostrar el servicio.
func (d Data) Notes() []string {
	if d.Running && d.DevicesOnline == nil {
		return []string{NoteNoAvailability}
	}
	return nil
}

type client struct {
	cfg integrations.Config
	now func() time.Time
}

// New crea la integración.
func New(cfg integrations.Config) integrations.Integration {
	return &client{cfg: cfg, now: time.Now}
}

// Target valida mqtt[s]://host[:puerto][/topic-base] y devuelve el topic base.
func Target(base string) (mqtt.Address, string, error) {
	address, err := mqtt.ParseURL(base)
	if err != nil {
		return address, "", err
	}
	// url.Parse toma «#» como un fragmento, que puede quedar vacío.
	if strings.Contains(base, "#") {
		return address, "", errors.New("el topic base no admite #")
	}
	if strings.HasPrefix(address.Path, "/") || strings.ContainsFunc(address.Path, unicode.IsControl) {
		return address, "", errors.New("el topic base no admite niveles vacíos ni caracteres de control")
	}
	topic := strings.TrimSuffix(address.Path, "/")
	if topic == "" {
		return address, DefaultBase, nil
	}
	if strings.ContainsAny(topic, "+# ") || strings.HasPrefix(topic, "$") || strings.Contains(topic, "//") {
		return address, "", errors.New("el topic base no admite +, #, espacios, niveles vacíos ni empezar por $")
	}
	return address, topic, nil
}

func fail(code, text string) error {
	return &integrations.Error{Code: code, Err: errors.New(text)}
}

// Forma de los mensajes. Solo se decodifican los campos usados; los numéricos
// van como any para que un valor raro se omita en vez de romper la lectura.
type bridgeInfo struct {
	Version         any  `json:"version"`
	PermitJoin      bool `json:"permit_join"`
	RestartRequired bool `json:"restart_required"`
	Config          struct {
		// 2.x: {"enabled": …}; 1.x: un booleano o un objeto sin enabled.
		Availability any `json:"availability"`
		Health       struct {
			Interval any `json:"interval"`
		} `json:"health"`
		Devices map[string]struct {
			Availability any  `json:"availability"`
			Disabled     bool `json:"disabled"`
		} `json:"devices"`
	} `json:"config"`
}

type bridgeDevice struct {
	IEEE     string `json:"ieee_address"`
	Name     string `json:"friendly_name"`
	Type     string `json:"type"`
	Disabled bool   `json:"disabled"`
}

type bridgeHealth struct {
	ResponseTime any `json:"response_time"`
	Process      struct {
		Uptime any `json:"uptime_sec"`
		Memory any `json:"memory_used_mb"`
	} `json:"process"`
}

// Collect lee el puente y, después, la disponibilidad de cada dispositivo vigilado.
func (c *client) Collect(ctx context.Context) (any, error) {
	_, base, err := Target(c.cfg.BaseURL)
	if err != nil {
		return nil, fail(integrations.CodeInternal, err.Error())
	}
	session, err := mqtt.Dial(ctx, c.cfg)
	if err != nil {
		return nil, err
	}
	defer session.Close()

	topicState, topicInfo, topicHealth, topicDevices := base+"/bridge/state", base+"/bridge/info", base+"/bridge/health", base+"/bridge/devices"
	values, err := session.Read([]string{topicState, topicInfo, topicHealth, topicDevices})
	if err != nil {
		return nil, err
	}
	if values[topicState] == nil || values[topicInfo] == nil || values[topicDevices] == nil {
		return nil, fail(CodeNotFound, "Zigbee2MQTT no publica su estado en el broker")
	}
	running, err := bridgeState(values[topicState])
	if err != nil {
		return nil, err
	}
	var info bridgeInfo
	if json.Unmarshal(values[topicInfo], &info) != nil {
		return nil, fail(integrations.CodeBadResponse, "bridge/info no es válido")
	}
	data := Data{Version: version(info.Version), Running: running}
	if !running {
		return data, nil
	}
	var devices []bridgeDevice
	if json.Unmarshal(values[topicDevices], &devices) != nil {
		return nil, fail(integrations.CodeBadResponse, "bridge/devices no es válido")
	}
	data.PermitJoin, data.RestartRequired = info.PermitJoin, info.RestartRequired

	// Los nombres solo sirven para suscribirse: no salen de esta función.
	var availability []string
	for _, d := range devices {
		options := info.Config.Devices[d.IEEE]
		if d.Type == "Coordinator" || d.Disabled || options.Disabled || d.Name == "" || strings.ContainsAny(d.Name, "+#") {
			continue
		}
		// availability: false es la forma de excluir un dispositivo.
		if options.Availability == false {
			continue
		}
		data.DevicesTotal++
		if watched(options.Availability, enabled(info.Config.Availability)) {
			availability = append(availability, base+"/"+d.Name+"/availability")
		}
	}
	if data.DevicesTotal == 0 {
		// Sin nada que vigilar no falta ningún dato: «0/0», sin nota.
		data.DevicesOnline = new(int)
	}
	if len(availability) > 0 {
		// Con la disponibilidad activada solo en algunos, el total es el de esos.
		data.DevicesTotal = len(availability)
		states, err := session.Read(availability)
		if err != nil {
			return nil, err
		}
		online := 0
		for _, topic := range availability {
			switch stateValue(states[topic]) {
			case "online":
				online++
			case "offline":
				data.DevicesOffline++
			}
		}
		// Si no llega ninguna (el usuario no puede leerlas), no es un «0/N» en verde.
		if len(states) > 0 {
			data.DevicesOnline = &online
		}
	}

	if raw := values[topicHealth]; raw != nil {
		var health bridgeHealth
		if json.Unmarshal(raw, &health) == nil {
			c.health(&data, health, info.Config.Health.Interval)
		}
	}
	return data, nil
}

// enabled lee la disponibilidad general: {"enabled": …} en 2.x; en 1.x, un
// booleano o un objeto con plazos, que la activa.
func enabled(v any) bool {
	switch v := v.(type) {
	case bool:
		return v
	case map[string]any:
		if on, ok := v["enabled"].(bool); ok {
			return on
		}
		return true
	}
	return false
}

// watched dice si Zigbee2MQTT sigue la disponibilidad de un dispositivo: su
// opción propia (true, false o un objeto con plazos) manda sobre la general.
func watched(option any, global bool) bool {
	switch v := option.(type) {
	case bool:
		return v
	case map[string]any:
		return true
	}
	return global
}

func (c *client) health(data *Data, health bridgeHealth, interval any) {
	minutes := defaultHealthInterval
	if v := whole(interval); v != nil && *v > 0 {
		minutes = *v
	}
	if sent := number(health.ResponseTime); sent != nil {
		age := c.now().Sub(time.UnixMilli(int64(*sent)))
		data.Stale = age > 3*time.Duration(minutes)*time.Minute
	}
	data.UptimeSeconds = whole(health.Process.Uptime)
	data.MemoryMB = number(health.Process.Memory)
}

// bridgeState lee bridge/state.
func bridgeState(raw []byte) (bool, error) {
	switch stateValue(raw) {
	case "online":
		return true, nil
	case "offline":
		return false, nil
	}
	return false, fail(integrations.CodeBadResponse, "estado de Zigbee2MQTT desconocido")
}

// stateValue lee {"state": …} o, en versiones antiguas, el texto suelto.
func stateValue(raw []byte) string {
	var message struct {
		State string `json:"state"`
	}
	if json.Unmarshal(raw, &message) == nil {
		return message.State
	}
	return strings.TrimSpace(string(raw))
}

func version(v any) string {
	text, _ := v.(string)
	text = strings.ToValidUTF8(strings.TrimSpace(text), "")
	if runes := []rune(text); len(runes) > maxText {
		return string(runes[:maxText])
	}
	return text
}

// number lee una cifra; lo que no lo sea se omite, para no mostrarlo como 0.
func number(v any) *float64 {
	f, ok := v.(float64)
	if !ok || math.IsNaN(f) || math.IsInf(f, 0) || f < 0 {
		return nil
	}
	return &f
}

func whole(v any) *int {
	f := number(v)
	if f == nil || *f > math.MaxInt32 {
		return nil
	}
	n := int(*f)
	return &n
}
