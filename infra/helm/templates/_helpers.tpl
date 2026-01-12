{{/*
═══════════════════════════════════════════════════════════════════════════════
  Temir - Helm Template Helpers
═══════════════════════════════════════════════════════════════════════════════
*/}}

{{/*
Expand the name of the chart.
*/}}
{{- define "temir.name" -}}
{{- default .Chart.Name .Values.nameOverride | trunc 63 | trimSuffix "-" }}
{{- end }}

{{/*
Create a default fully qualified app name.
*/}}
{{- define "temir.fullname" -}}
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
{{- define "temir.chart" -}}
{{- printf "%s-%s" .Chart.Name .Chart.Version | replace "+" "_" | trunc 63 | trimSuffix "-" }}
{{- end }}

{{/*
Common labels
*/}}
{{- define "temir.labels" -}}
helm.sh/chart: {{ include "temir.chart" . }}
{{ include "temir.selectorLabels" . }}
{{- if .Chart.AppVersion }}
app.kubernetes.io/version: {{ .Chart.AppVersion | quote }}
{{- end }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
app.kubernetes.io/part-of: temir
{{- end }}

{{/*
Selector labels
*/}}
{{- define "temir.selectorLabels" -}}
app.kubernetes.io/name: {{ include "temir.name" . }}
app.kubernetes.io/instance: {{ .Release.Name }}
{{- end }}

{{/*
Create the name of the service account to use
*/}}
{{- define "temir.serviceAccountName" -}}
{{- if .Values.serviceAccount.create }}
{{- default (include "temir.fullname" .) .Values.serviceAccount.name }}
{{- else }}
{{- default "default" .Values.serviceAccount.name }}
{{- end }}
{{- end }}

{{/*
Create the name of the API service account to use
*/}}
{{- define "temir.apiServiceAccountName" -}}
{{- if .Values.api.serviceAccount.create }}
{{- default (printf "%s-api" (include "temir.fullname" .)) .Values.api.serviceAccount.name }}
{{- else }}
{{- default (include "temir.serviceAccountName" .) .Values.api.serviceAccount.name }}
{{- end }}
{{- end }}

{{/*
Get the image repository for a service
*/}}
{{- define "temir.image" -}}
{{- $registry := .root.Values.global.imageRegistry -}}
{{- $repository := .service.image.repository | default (printf "%s/temir-%s" $registry .name) -}}
{{- $tag := .service.image.tag | default .root.Values.global.imageTag -}}
{{- printf "%s:%s" $repository $tag -}}
{{- end }}

{{/*
Get the image pull policy
*/}}
{{- define "temir.imagePullPolicy" -}}
{{- .service.image.pullPolicy | default .root.Values.global.imagePullPolicy -}}
{{- end }}

{{/*
Component labels for a specific service
*/}}
{{- define "temir.componentLabels" -}}
app.kubernetes.io/component: {{ .name }}
{{- end }}

{{/*
Pod security context
*/}}
{{- define "temir.podSecurityContext" -}}
{{- toYaml .Values.global.podSecurityContext | nindent 8 }}
{{- end }}

{{/*
Container security context
*/}}
{{- define "temir.containerSecurityContext" -}}
{{- toYaml .Values.global.containerSecurityContext | nindent 12 }}
{{- end }}

{{/*
Environment variables from secrets
*/}}
{{- define "temir.envFromSecrets" -}}
{{- range . }}
- secretRef:
    name: {{ . }}
{{- end }}
{{- end }}

{{/*
Image pull secrets
*/}}
{{- define "temir.imagePullSecrets" -}}
{{- range .Values.global.imagePullSecrets }}
- name: {{ .name }}
{{- end }}
{{- end }}
