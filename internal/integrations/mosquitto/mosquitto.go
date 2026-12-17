// Package mosquitto lee el estado de un broker Mosquitto y las estadísticas que
// publica en $SYS. Referencia: https://mosquitto.org/man/mosquitto-8.html
package mosquitto

import (
	"context"
	"errors"
	"math"
	"strconv"
	"strings"

	"github.com/izakdev/talaia/internal/integrations"
	"github.com/izakdev/talaia/internal/integrations/mqtt"
)

// NoteNoStats avisa de que el broker funciona, pero no deja leer $SYS.
const NoteNoStats = "mosquitto_no_stats"

const (
	topicVersion  = "$SYS/broker/version"
	topicUptime   = "$SYS/broker/uptime"
	topicClients  = "$SYS/broker/clients/connected"
	topicMessages = "$SYS/broker/load/messages/received/1min"
)

// maxText recorta los textos publicados.
const maxText = 128

// Data es la información pública del broker. No incluye su dirección, el
// usuario ni los clientes conectados, solo cuántos son.
type Data struct {
	Version           string   `json:"version"`
	ClientsConnected  *int     `json:"clients_connected"`
	MessagesPerMinute *float64 `json:"messages_per_minute"`
	UptimeSeconds     *int     `json:"uptime_seconds"`
	// Limited: el broker no ha dado ninguna estadística.
	Limited bool `json:"limited"`
}

// Notes devuelve los avisos que no impiden mostrar el servicio.
func (d Data) Notes() []string {
	if d.Limited {
		return []string{NoteNoStats}
	}
	return nil
}

type client struct{ cfg integrations.Config }

// New crea la integración.
func New(cfg integrations.Config) integrations.Integration { return &client{cfg} }

// Target valida una dirección mqtt://host[:puerto] o mqtts://host[:puerto].
func Target(base string) (mqtt.Address, error) {
	address, err := mqtt.ParseURL(base)
	if err == nil && address.Path != "" {
		err = errors.New("la dirección del broker no lleva ruta")
	}
	return address, err
}

// Collect lee las estadísticas del broker.
func (c *client) Collect(ctx context.Context) (any, error) {
	session, err := mqtt.Dial(ctx, c.cfg)
	if err != nil {
		return nil, err
	}
	defer session.Close()
	values, err := session.Read([]string{topicVersion, topicUptime, topicClients, topicMessages})
	if err != nil {
		return nil, err
	}
	data := Data{
		Version:           version(string(values[topicVersion])),
		MessagesPerMinute: number(string(values[topicMessages])),
		Limited:           len(values) == 0,
	}
	data.ClientsConnected = whole(string(values[topicClients]))
	// «3149 seconds».
	data.UptimeSeconds = whole(strings.TrimSuffix(string(values[topicUptime]), " seconds"))
	return data, nil
}

// version quita el prefijo de «mosquitto version 2.1.4».
func version(text string) string {
	text = strings.ToValidUTF8(strings.TrimSpace(strings.TrimPrefix(text, "mosquitto version ")), "")
	if runes := []rune(text); len(runes) > maxText {
		return string(runes[:maxText])
	}
	return text
}

// number lee una cifra; lo que no lo sea se omite, para no mostrarlo como 0.
func number(text string) *float64 {
	v, err := strconv.ParseFloat(strings.TrimSpace(text), 64)
	if err != nil || math.IsNaN(v) || math.IsInf(v, 0) || v < 0 {
		return nil
	}
	return &v
}

func whole(text string) *int {
	v, err := strconv.Atoi(strings.TrimSpace(text))
	if err != nil || v < 0 {
		return nil
	}
	return &v
}
