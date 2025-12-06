{{/*
═══════════════════════════════════════════════════════════════════════════════
  Agent Commons - Helm Template Helpers
═══════════════════════════════════════════════════════════════════════════════
*/}}

{{/*
Expand the name of the chart.
*/}}
{{- define "agent-commons.name" -}}
{{- default .Chart.Name .Values.nameOverride | trunc 63 | trimSuffix "-" }}
{{- end }}

{{/*
Create a default fully qualified app name.
*/}}
{{- define "agent-commons.fullname" -}}
{{- if .Values.fullnameOverride }}
{{- .Values.fullnameOverride | trunc 63 | trimSuffix "-" }}
{{- else }}
{{- $name := default .Chart.Name .Values.nameOverride }}
{{- if contains $name .Release.Name }}
{{- .Release.Name | trunc 63 | trimSuffix "-" }}
{{- else }}
{{- printf "%s-%s" .Release.Name $name | trunc 63 | trimSuffix "-" }}
{{- end }}
{{- end }}
{{- end }}

{{/*
Create chart name and version as used by the chart label.
*/}}
{{- define "agent-commons.chart" -}}
{{- printf "%s-%s" .Chart.Name .Chart.Version | replace "+" "_" | trunc 63 | trimSuffix "-" }}
{{- end }}

{{/*
Common labels
*/}}
{{- define "agent-commons.labels" -}}
helm.sh/chart: {{ include "agent-commons.chart" . }}
{{ include "agent-commons.selectorLabels" . }}
{{- if .Chart.AppVersion }}
app.kubernetes.io/version: {{ .Chart.AppVersion | quote }}
{{- end }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
app.kubernetes.io/part-of: agent-commons
{{- end }}

{{/*
Selector labels
*/}}
{{- define "agent-commons.selectorLabels" -}}
app.kubernetes.io/name: {{ include "agent-commons.name" . }}
app.kubernetes.io/instance: {{ .Release.Name }}
{{- end }}

{{/*
Create the name of the service account to use
*/}}
{{- define "agent-commons.serviceAccountName" -}}
{{- if .Values.serviceAccount.create }}
{{- default (include "agent-commons.fullname" .) .Values.serviceAccount.name }}
{{- else }}
{{- default "default" .Values.serviceAccount.name }}
{{- end }}
{{- end }}

{{/*
Get the image repository for a service
*/}}
{{- define "agent-commons.image" -}}
{{- $registry := .root.Values.global.imageRegistry -}}
{{- $repository := .service.image.repository | default (printf "%s/ac-%s" $registry .name) -}}
{{- $tag := .service.image.tag | default .root.Values.global.imageTag -}}
{{- printf "%s:%s" $repository $tag -}}
{{- end }}

{{/*
Get the image pull policy
*/}}
{{- define "agent-commons.imagePullPolicy" -}}
{{- .service.image.pullPolicy | default .root.Values.global.imagePullPolicy -}}
{{- end }}

{{/*
Component labels for a specific service
*/}}
{{- define "agent-commons.componentLabels" -}}
app.kubernetes.io/component: {{ .name }}
{{- end }}

{{/*
Pod security context
*/}}
{{- define "agent-commons.podSecurityContext" -}}
{{- toYaml .Values.global.podSecurityContext | nindent 8 }}
{{- end }}

{{/*
Container security context
*/}}
{{- define "agent-commons.containerSecurityContext" -}}
{{- toYaml .Values.global.containerSecurityContext | nindent 12 }}
{{- end }}

{{/*
Environment variables from secrets
*/}}
{{- define "agent-commons.envFromSecrets" -}}
{{- range . }}
- secretRef:
    name: {{ . }}
{{- end }}
{{- end }}

{{/*
Image pull secrets
*/}}
{{- define "agent-commons.imagePullSecrets" -}}
{{- range .Values.global.imagePullSecrets }}
- name: {{ .name }}
{{- end }}
{{- end }}

