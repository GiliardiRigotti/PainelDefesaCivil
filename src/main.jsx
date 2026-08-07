import React, { useEffect, useRef, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  CheckCircle2,
  Clock3,
  CloudRain,
  Columns3,
  Crosshair,
  ExternalLink,
  Eye,
  EyeOff,
  ImagePlus,
  LayoutDashboard,
  LogOut,
  MapPin,
  Megaphone,
  MessageSquareText,
  Radio,
  RefreshCw,
  Send,
  ShieldAlert,
  Siren,
  Thermometer,
  Trash2,
  UserCog,
  Users,
  X,
} from "lucide-react";
import L from "leaflet";
import { io } from "socket.io-client";
import "leaflet/dist/leaflet.css";
import "./styles.css";
import logoGoverno from "../logogoverno.png";
import logoPrefeitura from "../logoprefeitura.png";

const socket = io({ autoConnect: false, withCredentials: true });

const statusLabels = {
  triage: "Botão de pânico",
  open: "Aberta",
  dispatched: "Equipe acionada",
  in_progress: "Em atendimento",
  resolved: "Resolvida"
};

const kanbanColumns = [
  { id: "open", title: "Emergencia aberta" },
  { id: "dispatched", title: "Equipe acionada" },
  { id: "in_progress", title: "Em atendimento" },
  { id: "resolved", title: "Resolvida" }
];

const priorityLabels = {
  critica: "Critica",
  alta: "Alta",
  media: "Media"
};

const riskToPriority = {
  Critico: "critica",
  Alto: "alta",
  Medio: "media",
  Baixo: "media"
};

const assignedTeamOptions = [
  "Defesa Civil",
  "Guarda Municipal",
  "Bombeiros",
  "Policia Militar"
];

const riskFilterOptions = [
  { value: "", label: "Todos" },
  { value: "Baixo", label: "Baixo" },
  { value: "Medio", label: "Médio" },
  { value: "Alto", label: "Alto" },
  { value: "Critico", label: "Crítico" }
];

const balnearioCamboriuMapCenter = [-26.9906, -48.6354];
const mapTileUrl = "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";
const mapTileAttribution = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
const riskPinSvg = `
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 32" aria-hidden="true" focusable="false">
    <path d="M12 2C7.03 2 3 6.03 3 11c0 6.29 9 19 9 19s9-12.71 9-19c0-4.97-4.03-9-9-9Zm0 12.2A3.2 3.2 0 1 1 12 7.8a3.2 3.2 0 0 1 0 6.4Z" fill="currentColor" />
  </svg>
`;

function parseCoordinates(item) {
  const latitude = Number(item.latitude);
  const longitude = Number(item.longitude);

  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    return null;
  }

  return [latitude, longitude];
}

function createRiskPinIcon(riskLevel, status) {
  const isPending = isPendingTriageStatus(status);
  return L.divIcon({
    className: `risk-map-pin risk-map-pin-${String(riskLevel || "").toLowerCase()} ${isPending ? "risk-map-pin-pending" : ""}`,
    html: riskPinSvg,
    iconSize: [28, 36],
    iconAnchor: [14, 35],
    popupAnchor: [0, -30]
  });
}

function riskMapColor(riskLevel) {
  const normalized = String(riskLevel || "").toLowerCase();
  if (normalized === "baixo") return "#0f766e";
  if (normalized === "medio") return "#d97706";
  if (normalized === "alto") return "#dc2626";
  if (normalized === "critico") return "#7f1d1d";
  return "#2563eb";
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function renderOccurrencePopup(item) {
  const title = item.finalOccurrenceType || item.autoOccurrenceType || item.occurrence_type || item.category || "Area de risco";
  const risk = item.riskLevel || item.risk_level || "n/i";
  const operatorNote = item.publicNotes || item.operator_note || "";

  return `
    <article class="map-popup-card">
      <span class="risk-chip ${String(risk).toLowerCase()}">${escapeHtml(risk)}</span>
      <strong>${escapeHtml(title)}</strong>
      ${operatorNote ? `<p>${escapeHtml(operatorNote)}</p>` : ""}
    </article>
  `;
}

function isPendingTriageStatus(status) {
  return ["Pendente de triagem", "Recebida", "Aguardando triagem", "Em triagem"].includes(status);
}

function isPublishedMapStatus(status) {
  return ["Aprovada", "Em atendimento", "Resolvida"].includes(status);
}

function parseAssignedTeams(value) {
  return String(value || "")
    .split(",")
    .map((team) => team.trim())
    .filter(Boolean);
}

const cptecConditionLabels = {
  c: "Chuva",
  ec: "Encoberto com chuva",
  ci: "Chuvas isoladas",
  in: "Instavel",
  pp: "Possibilidade de pancadas",
  cm: "Chuva pela manha",
  cn: "Chuva a noite",
  pt: "Pancadas de chuva",
  pm: "Pancadas pela manha",
  np: "Nublado com pancadas",
  pc: "Pancadas de chuva",
  pn: "Parcialmente nublado",
  cv: "Chuvisco",
  ch: "Chuvoso",
  t: "Tempestade",
  ps: "Predominio de sol",
  e: "Encoberto",
  n: "Nublado",
  cl: "Ceu claro",
  nv: "Nevoeiro",
  g: "Geada",
  ne: "Neve"
};

const pages = {
  dashboard: {
    eyebrow: "Analise integrada",
    title: "Painel geral"
  },
  triage: {
    eyebrow: "Defesa Civil - Botão de pânico",
    title: "Botão de pânico"
  },
  kanban: {
    eyebrow: "Operacao de campo",
    title: "Chamados"
  },
  occurrenceMap: {
    eyebrow: "Georreferenciamento",
    title: "Mapa de areas de risco"
  },
  usuarios: {
    eyebrow: "Controle de acesso",
    title: "Usuarios do painel"
  },
  cameras: {
    eyebrow: "Monitoramento ao vivo",
    title: "Cameras de BC"
  },
  climate: {
    eyebrow: "Risco hidrometeorologico",
    title: "Monitoramento de clima"
  },
  avisos: {
    eyebrow: "Comunicacao oficial",
    title: "Avisos da Defesa Civil"
  }
};

function formatTime(value) {
  return new Intl.DateTimeFormat("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit"
  }).format(new Date(`${value}Z`));
}

function formatWeatherTime(value) {
  return new Intl.DateTimeFormat("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    day: "2-digit",
    month: "2-digit"
  }).format(new Date(value));
}

function formatForecastDate(value) {
  const [day, month, year] = String(value).split("/");

  if (day && month && year) {
    return `${day}/${month}`;
  }

  const parsed = new Date(`${value}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) {
    return "Data indisponivel";
  }

  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit"
  }).format(parsed);
}

async function request(path, options) {
  const response = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    ...options
  });

  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const fallbackMessage = response.status === 401
      ? "Sessao expirada. Entre novamente no painel."
      : "Falha ao comunicar com a API.";
    const error = new Error(body?.error || fallbackMessage);
    error.status = response.status;
    throw error;
  }

  return response.json();
}

function Stat({ icon: Icon, label, value, tone }) {
  return (
    <div className={`stat stat-${tone}`}>
      <Icon size={22} />
      <div>
        <strong>{value}</strong>
        <span>{label}</span>
      </div>
    </div>
  );
}

function Login({ onSuccess }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setLoading(true);

    try {
      const data = await request("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ username, password })
      });
      onSuccess(data.username);
    } catch (err) {
      setError(err.message || "Nao foi possivel entrar.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="login-screen">
      <form className="login-card" onSubmit={handleSubmit}>
        <ShieldAlert size={36} />
        <h1>Painel de Crise</h1>
        <p>Defesa Civil - Balneario Camboriu</p>

        <label>
          Usuario
          <input
            value={username}
            onChange={(event) => setUsername(event.target.value)}
            autoFocus
            required
          />
        </label>
        <label>
          Senha
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
        </label>

        {error && <div className="login-error">{error}</div>}

        <button type="submit" disabled={loading}>
          {loading ? "Entrando..." : "Entrar"}
        </button>
      </form>
    </div>
  );
}

function SideMenu({ activePage, onNavigate, username, isAdmin, onLogout }) {
  return (
    <aside className="side-menu">
      <div>
        <nav className="side-nav" aria-label="Menu principal">
          <button
            className={activePage === "dashboard" ? "active" : ""}
            onClick={() => onNavigate("dashboard")}
          >
            <LayoutDashboard size={20} />
            <span>Painel geral</span>
          </button>
          <button
            className={activePage === "kanban" ? "active" : ""}
            onClick={() => onNavigate("kanban")}
          >
            <Columns3 size={20} />
            <span>Chamados</span>
          </button>
          <button
            className={activePage === "climate" ? "active" : ""}
            onClick={() => onNavigate("climate")}
          >
            <CloudRain size={20} />
            <span>Clima</span>
          </button>
          <button
            className={activePage === "occurrenceMap" ? "active" : ""}
            onClick={() => onNavigate("occurrenceMap")}
          >
            <MapPin size={20} />
            <span>Mapa de risco</span>
          </button>
          <button
            className={activePage === "cameras" ? "active" : ""}
            onClick={() => onNavigate("cameras")}
          >
            <Radio size={20} />
            <span>Cameras de BC</span>
          </button>
          <button
            className={activePage === "avisos" ? "active" : ""}
            onClick={() => onNavigate("avisos")}
          >
            <Megaphone size={20} />
            <span>Avisos</span>
          </button>
          {isAdmin && (
            <button
              className={activePage === "usuarios" ? "active" : ""}
              onClick={() => onNavigate("usuarios")}
            >
              <Users size={20} />
              <span>Usuarios</span>
            </button>
          )}
        </nav>
      </div>

      <div className="side-menu-footer">
        <button className="logout-button" onClick={onLogout} title="Sair">
          <LogOut size={16} />
          <span>{username}</span>
        </button>
      </div>
    </aside>
  );
}

function GeneralDashboard({ incidents, onOpenKanban, onOpenOccurrenceMap }) {
  const [weather, setWeather] = useState(null);
  const [riskMapStats, setRiskMapStats] = useState(null);
  const [loadingWeather, setLoadingWeather] = useState(true);

  async function loadWeather() {
    setLoadingWeather(true);

    try {
      const [weatherData, occurrenceStats] = await Promise.all([
        request("/api/weather/balneario-camboriu"),
        request("/api/climate-occurrences/stats")
      ]);
      setWeather(weatherData);
      setRiskMapStats(occurrenceStats);
    } catch (error) {
      setWeather(null);
      setRiskMapStats(null);
    } finally {
      setLoadingWeather(false);
    }
  }

  useEffect(() => {
    loadWeather();
  }, []);

  const statusTotals = kanbanColumns.map((column) => ({
    ...column,
    count: incidents.filter((incident) => incident.status === column.id).length
  }));
  const openTotal = incidents.filter((incident) => ["open", "dispatched", "in_progress"].includes(incident.status)).length;
  const resolvedTotal = incidents.filter((incident) => incident.status === "resolved").length;
  const criticalTotal = incidents.filter((incident) => incident.priority === "critica").length;
  const highTotal = incidents.filter((incident) => incident.priority === "alta").length;
  const latestIncidents = incidents.filter((incident) => incident.status !== "triage").slice(0, 5);
  const pendingRiskMapTotal = (riskMapStats?.byStatus || [])
    .filter((item) => isPendingTriageStatus(item.status))
    .reduce((total, item) => total + Number(item.total || 0), 0);
  const maxStatusCount = Math.max(...statusTotals.map((item) => item.count), 1);
  const operationLevel = weather?.riskLevel === "critico" || criticalTotal > 2
    ? "Atencao maxima"
    : weather?.riskLevel === "alto" || openTotal > 3
      ? "Operacao reforcada"
      : "Monitoramento ativo";

  const climateSignal = weather
    ? `${weather.riskText} com ${weather.totals.rain24h} mm previstos em 24h`
    : loadingWeather
      ? "Atualizando dados climaticos"
      : "Analise climatica indisponivel";

  return (
    <section className="dashboard-panel">
      <div className="dashboard-hero">
        <div>
          <span className="eyebrow">Balneario Camboriu</span>
          <h2>{operationLevel}</h2>
          <p>{climateSignal}</p>
        </div>
        <button className="icon-action" onClick={loadWeather} title="Atualizar clima">
          <RefreshCw size={18} />
        </button>
      </div>

      <div className="dashboard-summary">
        <article className={weather ? `risk-card ${weather.riskLevel}` : "dashboard-card"}>
          <span>Risco climatico</span>
          <strong>{weather?.riskScore ?? "--"}</strong>
          <p>{weather?.riskText ?? "Aguardando atualizacao"}</p>
        </article>
        <button type="button" className="dashboard-card dashboard-card-button" onClick={onOpenKanban}>
          <Siren size={22} />
          <span>Chamados ativos</span>
          <strong>{openTotal}</strong>
          <p>{criticalTotal} criticas / {highTotal} alta prioridade</p>
        </button>
        <button type="button" className="dashboard-card dashboard-card-button" onClick={onOpenOccurrenceMap}>
          <MapPin size={22} />
          <span>Informativos do mapa</span>
          <strong>{pendingRiskMapTotal}</strong>
          <p>{pendingRiskMapTotal ? "Aguardando aprovacao do operador" : "Nenhum novo informativo pendente"}</p>
        </button>
        <article className="dashboard-card">
          <CheckCircle2 size={22} />
          <span>Encerrados</span>
          <strong>{resolvedTotal}</strong>
          <p>Chamados resolvidos ou nao emergenciais</p>
        </article>
      </div>

      <div className="dashboard-grid">
        <section className="analysis-card">
          <header>
            <h3>Fluxo operacional</h3>
            <span>Da abertura ao encerramento</span>
          </header>
          <div className="flow-bars">
            {statusTotals.map((item) => (
              <div key={item.id}>
                <span>{item.title}</span>
                <strong>{item.count}</strong>
                <i style={{ width: `${(item.count / maxStatusCount) * 100}%` }} />
              </div>
            ))}
          </div>
        </section>

        <section className="analysis-card">
          <header>
            <h3>Clima e alertas</h3>
            <span>{weather?.inmetAlerts ? `${weather.inmetAlerts.localCount} local / ${weather.inmetAlerts.stateCount} em SC` : "INMET"}</span>
          </header>
          <div className="climate-insight-list">
            <div>
              <CloudRain size={18} />
              <span>Chuva 24h</span>
              <strong>{weather ? `${weather.totals.rain24h} mm` : "--"}</strong>
            </div>
            <div>
              <Siren size={18} />
              <span>Rajada maxima</span>
              <strong>{weather ? `${weather.totals.maxGust} km/h` : "--"}</strong>
            </div>
            <div>
              <Thermometer size={18} />
              <span>Estacao oficial</span>
              <strong>{weather?.sources?.inmetStation?.nearest?.code ?? "--"}</strong>
            </div>
          </div>
          {weather?.recommendations?.length ? (
            <p className="dashboard-note">{weather.recommendations[0]}</p>
          ) : (
            <p className="dashboard-note">Sem recomendacao climatica disponivel no momento.</p>
          )}
        </section>

        <section className="analysis-card">
          <header>
            <h3>Ultimos acionamentos</h3>
            <span>BC Digital</span>
          </header>
          <div className="latest-list">
            {latestIncidents.length ? latestIncidents.map((incident) => (
              <article key={incident.id}>
                <span className={`priority-dot ${incident.priority}`} />
                <div>
                  <strong>{incident.citizenName}</strong>
                  <p>{incident.emergencyType}</p>
                </div>
                <em>{statusLabels[incident.status]}</em>
              </article>
            )) : (
              <p className="muted-text">Nenhum chamado registrado.</p>
            )}
          </div>
        </section>
      </div>
    </section>
  );
}

function IncidentList({ incidents, activeId, onSelect }) {
  return (
    <aside className="queue-panel">
      <div className="panel-heading">
        <div>
          <span className="eyebrow">BC Digital</span>
          <h2>Entrada de panico</h2>
        </div>
        <Radio size={22} />
      </div>

      <div className="queue-list">
        {incidents.map((incident) => (
          <button
            className={`queue-item ${incident.id === activeId ? "active" : ""}`}
            key={incident.id}
            onClick={() => onSelect(incident.id)}
          >
            <span className={`priority-dot ${incident.priority}`} />
            <span>
              <strong>{incident.citizenName}</strong>
              <small>{incident.neighborhood || "Localizacao recebida"}</small>
            </span>
            <em>{formatTime(incident.createdAt)}</em>
          </button>
        ))}
      </div>
    </aside>
  );
}

function ChatTriage({ incident, messages, onSend, onConfirm, onCloseAsNotEmergency, onUpdateDraft, draft }) {
  const [imageFile, setImageFile] = useState(null);
  const [imagePreview, setImagePreview] = useState(null);
  const [showConfirmForm, setShowConfirmForm] = useState(false);
  const [classification, setClassification] = useState(null);
  const [loadingClassification, setLoadingClassification] = useState(false);
  const [category, setCategory] = useState("");
  const [occurrence, setOccurrence] = useState("");
  const [subtype, setSubtype] = useState("");
  const [riskLevel, setRiskLevel] = useState(incident?.priority || "alta");
  const [assignedTeams, setAssignedTeams] = useState(parseAssignedTeams(incident?.assignedTeam || "Defesa Civil"));
  const [description, setDescription] = useState("");
  const fileInputRef = useRef(null);

  useEffect(() => {
    setShowConfirmForm(false);
    setRiskLevel(incident?.priority || "alta");
    setAssignedTeams(parseAssignedTeams(incident?.assignedTeam || "Defesa Civil"));
    setCategory("");
    setOccurrence("");
    setSubtype("");
    setDescription("");
  }, [incident?.id, incident?.priority, incident?.assignedTeam]);

  useEffect(() => {
    if (!incident) {
      setClassification(null);
      return;
    }

    const text = [
      incident.citizenName,
      incident.address,
      incident.emergencyType,
      incident.notes,
      ...messages.map((message) => message.text),
    ].filter(Boolean).join(". ");

    setLoadingClassification(true);
    request(`/api/incidents/${incident.id}/reclassify`, {
      method: "POST",
      body: JSON.stringify({ text })
    })
      .then((data) => {
        const suggested = data?.suggested || data;
        setClassification(data);
        setCategory(suggested.categoria || "");
        setOccurrence(suggested.ocorrencia || "");
        setSubtype(suggested.subtipo || "");
        setRiskLevel(riskToPriority[suggested.risco] || suggested.prioridade || incident.priority || "alta");
        setAssignedTeams(parseAssignedTeams([
          suggested.responsavel_principal,
          ...(suggested.orgaos_apoio || []),
        ].join(", ")));
      })
      .catch(() => setClassification(null))
      .finally(() => setLoadingClassification(false));
  }, [incident?.id, messages]);

  function handleImageSelect(event) {
    const file = event.target.files[0];
    if (!file) return;
    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
  }

  function handleRemoveImage() {
    setImageFile(null);
    if (imagePreview) URL.revokeObjectURL(imagePreview);
    setImagePreview(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function handleSubmit(event) {
    event.preventDefault();
    if (!draft.trim() && !imageFile) return;
    onSend(event, imageFile);
    setImageFile(null);
    if (imagePreview) URL.revokeObjectURL(imagePreview);
    setImagePreview(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function handleConfirmSubmit(event) {
    event.preventDefault();
    const trimmedDescription = description.trim();
    if (!trimmedDescription || !assignedTeams.length) return;
    onConfirm({
      priority: riskLevel,
      assignedTeam: assignedTeams.join(", "),
      description: trimmedDescription,
      finalClassification: {
        categoria: category,
        ocorrencia: occurrence,
        subtipo: subtype,
        risco: priorityLabels[riskLevel] || riskLevel,
        prioridade: riskLevel,
        responsavel_principal: assignedTeams[0],
        orgaos_apoio: assignedTeams.slice(1),
        descricao: trimmedDescription,
        suggested: classification?.suggested || classification || null,
      }
    });
  }

  function toggleAssignedTeam(team) {
    setAssignedTeams((current) => {
      if (current.includes(team)) {
        return current.filter((item) => item !== team);
      }
      return [...current, team];
    });
  }

  if (!incident) {
    return (
      <section className="chat-panel empty-state">
        <ShieldAlert size={42} />
        <h2>Nenhum acionamento no botão de pânico</h2>
        <p>Quando o botao de panico for acionado no BC Digital, o chamado aparece aqui com GPS, dados do cidadao e chat de emergencia.</p>
      </section>
    );
  }

  return (
    <section className="chat-panel">
      <div className="citizen-header">
        <div>
          <span className="eyebrow">Chat de emergencia</span>
          <h2>{incident.citizenName}</h2>
          <p>
            <MapPin size={16} />
            {incident.address}
          </p>
        </div>
        <span className={`badge ${incident.priority}`}>{priorityLabels[incident.priority]}</span>
      </div>

      <div className="detail-grid">
        <div>
          <span>Telefone</span>
          <strong>{incident.phone || "Nao informado"}</strong>
        </div>
        <div>
          <span>GPS</span>
          <strong>{incident.latitude}, {incident.longitude}</strong>
        </div>
        <div>
          <span>Status</span>
          <strong>{statusLabels[incident.status]}</strong>
        </div>
      </div>

      <div className="messages">
        {messages.map((message) => (
          <div className={`message ${message.sender}`} key={message.id}>
            <span>{message.sender === "operador" ? "Atendente" : "Cidadao"}</span>
            {message.imageUrl && (
              <a href={message.imageUrl} target="_blank" rel="noopener noreferrer">
                <img src={message.imageUrl} alt="Foto" className="message-image" />
              </a>
            )}
            {message.text && message.text !== "Localizacao compartilhada" && <p>{message.text}</p>}
            {message.latitude != null && message.longitude != null && (
              <a
                className="message-location"
                href={`https://www.google.com/maps?q=${message.latitude},${message.longitude}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                <MapPin size={14} />
                Localizacao compartilhada ({message.latitude.toFixed(5)}, {message.longitude.toFixed(5)})
              </a>
            )}
          </div>
        ))}
      </div>

      {imagePreview && (
        <div className="image-preview-wrapper">
          <img src={imagePreview} alt="Preview" className="image-preview-thumb" />
          <button type="button" className="remove-image-btn" onClick={handleRemoveImage}>×</button>
        </div>
      )}

      <form className="reply-box" onSubmit={handleSubmit}>
        <input
          type="file"
          accept="image/*"
          ref={fileInputRef}
          onChange={handleImageSelect}
          style={{ display: "none" }}
        />
        <button type="button" className="attach-btn" onClick={() => fileInputRef.current?.click()} title="Anexar foto">
          <ImagePlus size={18} />
        </button>
        <input
          value={draft}
          onChange={(event) => onUpdateDraft(event.target.value)}
          placeholder="Digite a mensagem do botão de pânico..."
        />
        <button type="submit" title="Enviar mensagem">
          <Send size={18} />
        </button>
      </form>

      <div className="triage-actions">
        <button type="button" className="primary-action" onClick={() => setShowConfirmForm(true)}>
          <Siren size={18} />
          Confirmar emergencia
        </button>
        <button type="button" className="secondary-action" onClick={onCloseAsNotEmergency}>
          <CheckCircle2 size={18} />
          Nao e emergencia
        </button>
      </div>

      {showConfirmForm && (
        <form className="confirm-emergency-form" onSubmit={handleConfirmSubmit}>
          <section className="classification-suggestion">
            <header>
              <strong>Classificacao sugerida</strong>
              <span>{loadingClassification ? "analisando" : classification?.suggested?.confianca || classification?.confianca || "regra"}</span>
            </header>
            {classification ? (
              <>
                <p>{classification.suggested?.justificativa || classification.justificativa}</p>
                <div>
                  {(classification.suggested?.palavras_identificadas || classification.palavras_identificadas || []).slice(0, 8).map((word) => (
                    <span key={word}>{word}</span>
                  ))}
                </div>
              </>
            ) : (
              <p>{loadingClassification ? "Identificando palavras de peso na conversa." : "Sem sugestao carregada. O operador pode classificar manualmente."}</p>
            )}
          </section>
          <label>
            Categoria
            <input value={category} onChange={(event) => setCategory(event.target.value)} required />
          </label>
          <label>
            Ocorrencia
            <input value={occurrence} onChange={(event) => setOccurrence(event.target.value)} required />
          </label>
          <label>
            Subtipo
            <input value={subtype} onChange={(event) => setSubtype(event.target.value)} />
          </label>
          <label>
            Nivel de risco
            <select value={riskLevel} onChange={(event) => setRiskLevel(event.target.value)}>
              {Object.entries(priorityLabels).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </label>
          <fieldset className="team-choice-group">
            <legend>Entidades responsaveis</legend>
            <div>
              {assignedTeamOptions.map((team) => (
                <label className="team-choice" key={team}>
                  <input
                    type="checkbox"
                    checked={assignedTeams.includes(team)}
                    onChange={() => toggleAssignedTeam(team)}
                  />
                  <span>{team}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <label>
            Descricao do chamado
            <textarea
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="Descreva a situacao confirmada para aparecer nos chamados..."
              maxLength={600}
              rows={3}
              required
            />
          </label>
          <div className="confirm-emergency-actions">
            <button type="button" className="secondary-action" onClick={() => setShowConfirmForm(false)}>
              Cancelar
            </button>
            <button type="submit" className="primary-action">
              <Siren size={18} />
              Enviar para atendimento
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

const emptyRiskDraft = { riskLevel: "", occurrenceType: "", operatorNote: "", affectedRadiusM: "", publishOnMap: false };

function Kanban({ incidents, onMove }) {
  const [detailIncident, setDetailIncident] = useState(null);
  const [detailMessages, setDetailMessages] = useState([]);
  const [loadingDetails, setLoadingDetails] = useState(false);

  const [riskArea, setRiskArea] = useState(null);
  const [riskDraft, setRiskDraft] = useState(emptyRiskDraft);
  const [riskLoading, setRiskLoading] = useState(false);
  const [riskSaving, setRiskSaving] = useState(false);
  const [riskError, setRiskError] = useState("");
  const [riskFeedback, setRiskFeedback] = useState("");

  async function loadRiskArea(occurrenceId) {
    setRiskLoading(true);
    setRiskError("");
    try {
      const occurrence = await request(`/api/climate-occurrences/${occurrenceId}`);
      setRiskArea(occurrence);
      setRiskDraft({
        riskLevel: occurrence.riskLevel || "",
        occurrenceType: occurrence.finalOccurrenceType || occurrence.autoOccurrenceType || "",
        operatorNote: occurrence.internalNotes || "",
        affectedRadiusM: occurrence.affectedRadiusM || "",
        publishOnMap: isPublishedMapStatus(occurrence.status),
      });
    } catch {
      setRiskArea(null);
      setRiskError("Nao foi possivel carregar a area de risco vinculada.");
    } finally {
      setRiskLoading(false);
    }
  }

  async function saveRiskArea() {
    if (!detailIncident) return;
    setRiskError("");
    setRiskFeedback("");

    if (!riskDraft.riskLevel) {
      setRiskError("Escolha o grau de periculosidade.");
      return;
    }
    if (riskDraft.publishOnMap && !riskDraft.occurrenceType) {
      setRiskError("Informe o tipo de ocorrencia para publicar no mapa.");
      return;
    }
    if (riskDraft.publishOnMap && (riskArea?.latitude == null || riskArea?.longitude == null)) {
      setRiskError("Ocorrencia sem GPS valido nao pode ir para o mapa.");
      return;
    }

    setRiskSaving(true);
    try {
      const result = await request(`/api/incidents/${detailIncident.id}/risk-area`, {
        method: "POST",
        body: JSON.stringify(riskDraft)
      });
      setRiskArea(result.occurrence);
      setDetailIncident(result.incident);
      const published = isPublishedMapStatus(result.occurrence.status);
      setRiskDraft((current) => ({ ...current, publishOnMap: published }));
      setRiskFeedback(
        published
          ? `Avaliacao salva. Periculosidade ${result.occurrence.riskLevel} e ocorrencia publicada no mapa de risco.`
          : `Avaliacao salva. Periculosidade ${result.occurrence.riskLevel}, sem publicacao no mapa.`
      );
    } catch (err) {
      setRiskError(err.message || "Nao foi possivel salvar a avaliacao.");
    } finally {
      setRiskSaving(false);
    }
  }

  function handleDragStart(event, incidentId) {
    event.dataTransfer.setData("text/plain", String(incidentId));
    event.dataTransfer.effectAllowed = "move";
  }

  function handleDrop(event, status) {
    event.preventDefault();
    const incidentId = Number(event.dataTransfer.getData("text/plain"));
    const incident = incidents.find((item) => item.id === incidentId);

    if (!incident || incident.status === status) {
      return;
    }

    onMove(incidentId, status);
  }

  async function openIncidentDetails(incident) {
    setDetailIncident(incident);
    setDetailMessages([]);
    setLoadingDetails(true);
    setRiskArea(null);
    setRiskDraft(emptyRiskDraft);
    setRiskError("");
    setRiskFeedback("");

    if (incident.climateOccurrenceId) {
      loadRiskArea(incident.climateOccurrenceId);
    }

    try {
      const data = await request(`/api/incidents/${incident.id}/messages`);
      setDetailMessages(data);
    } catch {
      setDetailMessages([]);
    } finally {
      setLoadingDetails(false);
    }
  }

  return (
    <section className="kanban-panel">
      <div className="kanban-board">
        {kanbanColumns.map((column) => {
          const cards = incidents.filter((incident) => incident.status === column.id);
          return (
            <div className="kanban-column" key={column.id}>
              <header>
                <h3>{column.title}</h3>
                <span>{cards.length}</span>
              </header>
              <div
                className="card-stack"
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => handleDrop(event, column.id)}
              >
                {cards.map((incident) => (
                  <article
                    className="incident-card"
                    draggable
                    key={incident.id}
                    onDragStart={(event) => handleDragStart(event, incident.id)}
                  >
                    <div>
                      <span className={`badge ${incident.priority}`}>{priorityLabels[incident.priority]}</span>
                      <strong>{incident.emergencyType}</strong>
                    </div>
                    <div className="team-tags" aria-label="Entidades responsaveis">
                      {parseAssignedTeams(incident.assignedTeam).map((team) => (
                        <span key={team}>{team}</span>
                      ))}
                    </div>
                    <p>{incident.notes || incident.address}</p>
                    {incident.notes && <small>{incident.address}</small>}
                    <small>{incident.citizenName}</small>
                    <button
                      type="button"
                      className="open-card-button"
                      onClick={() => openIncidentDetails(incident)}
                      title="Abrir detalhes"
                    >
                      <Eye size={14} />
                      Abrir
                    </button>
                  </article>
                ))}
              </div>
            </div>
          );
        })}
      </div>
      {detailIncident && (
        <div className="incident-detail-overlay" role="dialog" aria-modal="true" aria-label="Detalhes do chamado">
          <section className="incident-detail-modal">
            <header>
              <div>
                <span className="eyebrow">Atendimento #{detailIncident.id}</span>
                <h2>{detailIncident.emergencyType}</h2>
              </div>
              <button className="icon-action" onClick={() => setDetailIncident(null)} title="Fechar">
                <EyeOff size={16} />
              </button>
            </header>

            <div className="incident-detail-grid">
              <div>
                <span>Risco</span>
                <strong>{priorityLabels[detailIncident.priority] || detailIncident.priority}</strong>
              </div>
              <div>
                <span>Status</span>
                <strong>{statusLabels[detailIncident.status]}</strong>
              </div>
              <div>
                <span>Cidadao</span>
                <strong>{detailIncident.citizenName}</strong>
              </div>
              <div>
                <span>Telefone</span>
                <strong>{detailIncident.phone || "Nao informado"}</strong>
              </div>
              <div>
                <span>Bairro</span>
                <strong>{detailIncident.neighborhood || "Nao informado"}</strong>
              </div>
              <div>
                <span>Criado em</span>
                <strong>{formatTime(detailIncident.createdAt)}</strong>
              </div>
            </div>

            <section className="incident-detail-section">
              <h3>Entidades responsaveis</h3>
              <div className="team-tags">
                {parseAssignedTeams(detailIncident.assignedTeam).map((team) => (
                  <span key={team}>{team}</span>
                ))}
              </div>
            </section>

            <section className="incident-detail-section">
              <h3>Descricao da situacao</h3>
              <p className="incident-notes">{detailIncident.notes || "Sem descricao registrada."}</p>
            </section>

            <section className="incident-detail-section">
              <h3>Localizacao</h3>
              <p>{detailIncident.address}</p>
              {detailIncident.latitude != null && detailIncident.longitude != null && (
                <a
                  className="message-location"
                  href={`https://www.google.com/maps?q=${detailIncident.latitude},${detailIncident.longitude}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <MapPin size={14} />
                  Abrir no mapa ({Number(detailIncident.latitude).toFixed(5)}, {Number(detailIncident.longitude).toFixed(5)})
                </a>
              )}
            </section>

            {detailIncident.climateOccurrenceId && (
              <section className="incident-detail-section risk-area-section">
                <h3>Area de risco</h3>
                {riskLoading ? (
                  <p className="muted-text">Carregando area de risco...</p>
                ) : !riskArea ? (
                  <p className="muted-text">{riskError || "Area de risco nao encontrada."}</p>
                ) : (
                  <>
                    <div className="risk-area-meta">
                      <div>
                        <span>Protocolo</span>
                        <strong>{riskArea.protocolNumber}</strong>
                      </div>
                      <div>
                        <span>No mapa publico</span>
                        <strong>{isPublishedMapStatus(riskArea.status) ? "Publicada" : "Nao publicada"}</strong>
                      </div>
                    </div>

                    {riskArea.photos?.length > 0 && (
                      <div className="detail-photo-grid">
                        {riskArea.photos.map((photo) => (
                          <a href={photo.fileUrl} target="_blank" rel="noopener noreferrer" key={photo.id}>
                            <img src={photo.thumbnailUrl || photo.fileUrl} alt="Foto da area de risco" />
                          </a>
                        ))}
                      </div>
                    )}

                    <div className="risk-area-form">
                      <label>
                        Grau de periculosidade
                        <select
                          value={riskDraft.riskLevel}
                          onChange={(event) => setRiskDraft((current) => ({ ...current, riskLevel: event.target.value }))}
                        >
                          <option value="">Selecionar</option>
                          {officialRiskOptions.map((risk) => <option key={risk} value={risk}>{risk}</option>)}
                        </select>
                      </label>
                      <label>
                        Tipo de ocorrencia
                        <select
                          value={riskDraft.occurrenceType}
                          onChange={(event) => setRiskDraft((current) => ({ ...current, occurrenceType: event.target.value }))}
                        >
                          <option value="">Selecionar tipo</option>
                          {officialOccurrenceTypeOptions.map((type) => <option key={type} value={type}>{type}</option>)}
                        </select>
                      </label>
                      <label>
                        Raio afetado (m)
                        <input
                          type="number"
                          min="0"
                          value={riskDraft.affectedRadiusM}
                          onChange={(event) => setRiskDraft((current) => ({ ...current, affectedRadiusM: event.target.value }))}
                          placeholder="Opcional"
                        />
                      </label>
                    </div>

                    <label className="risk-area-note">
                      Observacao do operador
                      <textarea
                        rows={2}
                        value={riskDraft.operatorNote}
                        onChange={(event) => setRiskDraft((current) => ({ ...current, operatorNote: event.target.value }))}
                        placeholder="Aparece no card do pin quando publicada."
                      />
                    </label>

                    <label className="risk-area-toggle">
                      <input
                        type="checkbox"
                        checked={riskDraft.publishOnMap}
                        onChange={(event) => setRiskDraft((current) => ({ ...current, publishOnMap: event.target.checked }))}
                      />
                      <span>
                        Publicar no mapa de risco
                        <small>
                          {riskArea.latitude != null && riskArea.longitude != null
                            ? `Ponto do formulario: ${Number(riskArea.latitude).toFixed(5)}, ${Number(riskArea.longitude).toFixed(5)}`
                            : "Sem GPS valido — nao pode ser publicada."}
                        </small>
                      </span>
                    </label>

                    {riskError && <div className="inline-warning compact">{riskError}</div>}
                    {riskFeedback && <div className="inline-success compact">{riskFeedback}</div>}
                  </>
                )}
              </section>
            )}

            {/* Chat desativado: chamados novos nascem sem conversa. A secao so
                aparece para os atendimentos antigos, que ainda tem historico. */}
            {(loadingDetails || detailMessages.length > 0) && (
            <section className="incident-detail-section">
              <h3>Historico do atendimento</h3>
              {loadingDetails ? (
                <p className="muted-text">Carregando conversa...</p>
              ) : (
                <div className="detail-message-list">
                  {detailMessages.map((message) => (
                    <article key={message.id}>
                      <span>{message.sender === "operador" ? "Atendente" : "Cidadao"} - {formatTime(message.createdAt)}</span>
                      {message.text && <p>{message.text}</p>}
                      {message.latitude != null && message.longitude != null && (
                        <a
                          className="message-location"
                          href={`https://www.google.com/maps?q=${message.latitude},${message.longitude}`}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <MapPin size={14} />
                          Localizacao compartilhada
                        </a>
                      )}
                    </article>
                  ))}
                </div>
              )}
            </section>
            )}

            <footer className="incident-detail-actions">
              {detailIncident.climateOccurrenceId && riskArea && (
                <button type="button" className="primary-action" onClick={saveRiskArea} disabled={riskSaving}>
                  {riskSaving ? "Salvando..." : "Salvar avaliacao"}
                </button>
              )}
              <button type="button" className="secondary-action" onClick={() => setDetailIncident(null)}>
                Fechar
              </button>
            </footer>
          </section>
        </div>
      )}
    </section>
  );
}

const emptyAgentDraft = { name: "", cpf: "", email: "", password: "" };

function formatCpf(value) {
  const digits = String(value || "").replace(/\D/g, "");
  return digits.length === 11
    ? `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`
    : digits;
}

function UsersPanel({ currentUserId }) {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState(emptyAgentDraft);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [resetFor, setResetFor] = useState(null);
  const [resetPassword, setResetPassword] = useState("");

  const loadUsers = async () => {
    setLoading(true);
    try {
      setUsers(await request("/api/users"));
    } catch (err) {
      setError(err.message || "Nao foi possivel carregar os usuarios.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadUsers();
  }, []);

  async function handleCreate(event) {
    event.preventDefault();
    setError("");
    setFeedback("");
    setSaving(true);
    try {
      const created = await request("/api/users", { method: "POST", body: JSON.stringify(draft) });
      setDraft(emptyAgentDraft);
      setFeedback(`Agente ${created.name} cadastrado. Ele entra no painel com o e-mail e a senha definidos aqui.`);
      await loadUsers();
    } catch (err) {
      setError(err.message || "Nao foi possivel cadastrar o agente.");
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(user) {
    setError("");
    setFeedback("");
    try {
      await request(`/api/users/${user.id}`, {
        method: "PATCH",
        body: JSON.stringify({ isActive: !user.isActive })
      });
      setFeedback(`Acesso de ${user.name} ${user.isActive ? "desativado" : "reativado"}.`);
      await loadUsers();
    } catch (err) {
      setError(err.message || "Nao foi possivel alterar o acesso.");
    }
  }

  async function handleResetPassword(event) {
    event.preventDefault();
    setError("");
    setFeedback("");
    setSaving(true);
    try {
      await request(`/api/users/${resetFor.id}/password`, {
        method: "POST",
        body: JSON.stringify({ newPassword: resetPassword })
      });
      setFeedback(`Senha de ${resetFor.name} redefinida. Passe a nova senha para o agente.`);
      setResetFor(null);
      setResetPassword("");
    } catch (err) {
      setError(err.message || "Nao foi possivel redefinir a senha.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="users-panel">
      <section className="analysis-card">
        <header>
          <h3>Cadastrar agente</h3>
          <span>O agente acessa o painel com o e-mail e a senha definidos aqui</span>
        </header>
        <form className="agent-form" onSubmit={handleCreate}>
          <label>
            Nome
            <input
              value={draft.name}
              onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))}
              placeholder="Nome completo"
              required
            />
          </label>
          <label>
            CPF
            <input
              value={draft.cpf}
              onChange={(event) => setDraft((current) => ({ ...current, cpf: event.target.value }))}
              placeholder="000.000.000-00"
              inputMode="numeric"
              required
            />
          </label>
          <label>
            E-mail
            <input
              type="email"
              value={draft.email}
              onChange={(event) => setDraft((current) => ({ ...current, email: event.target.value }))}
              placeholder="agente@bc.sc.gov.br"
              required
            />
          </label>
          <label>
            Senha inicial
            <input
              type="text"
              value={draft.password}
              onChange={(event) => setDraft((current) => ({ ...current, password: event.target.value }))}
              placeholder="Minimo 8 caracteres"
              minLength={8}
              required
            />
          </label>
          <div className="agent-form-actions">
            <button type="submit" className="primary-action" disabled={saving}>
              {saving ? "Salvando..." : "Cadastrar agente"}
            </button>
          </div>
        </form>
        <p className="muted-text">
          A senha aparece em texto para voce poder repassar ao agente. Ele pode troca-la depois em Trocar senha.
        </p>
      </section>

      {error && <div className="inline-warning compact">{error}</div>}
      {feedback && <div className="inline-success compact">{feedback}</div>}

      <section className="analysis-card">
        <header>
          <h3>Acessos ativos</h3>
          <span>{users.length} usuario(s)</span>
        </header>
        {loading ? (
          <p className="muted-text">Carregando usuarios...</p>
        ) : (
          <div className="user-list">
            {users.map((user) => (
              <article className={`user-row${user.isActive ? "" : " inactive"}`} key={user.id}>
                <div className="user-identity">
                  <strong>{user.name}</strong>
                  <small>{user.email || "sem e-mail"}</small>
                  <small>{user.cpf ? formatCpf(user.cpf) : "sem CPF"}</small>
                </div>
                <div className="user-tags">
                  <span className={`badge ${user.role === "admin" ? "critica" : "media"}`}>
                    {user.role === "admin" ? "Administrador" : "Agente"}
                  </span>
                  {!user.isActive && <span className="badge">Desativado</span>}
                  {user.id === currentUserId && <span className="badge">Voce</span>}
                </div>
                <div className="user-actions">
                  <button type="button" className="secondary-action" onClick={() => { setResetFor(user); setResetPassword(""); }}>
                    <UserCog size={14} />
                    Redefinir senha
                  </button>
                  {user.id !== currentUserId && (
                    <button type="button" className="secondary-action danger" onClick={() => handleToggleActive(user)}>
                      {user.isActive ? "Desativar" : "Reativar"}
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {resetFor && (
        <div className="incident-detail-overlay" role="dialog" aria-modal="true" aria-label="Redefinir senha">
          <form className="incident-detail-modal reset-password-modal" onSubmit={handleResetPassword}>
            <header>
              <div>
                <span className="eyebrow">Controle de acesso</span>
                <h2>Redefinir senha de {resetFor.name}</h2>
              </div>
              <button type="button" className="icon-action" onClick={() => setResetFor(null)} title="Fechar">
                <X size={16} />
              </button>
            </header>
            <p className="muted-text">
              Nao e preciso saber a senha atual. Defina uma nova e repasse ao agente, que pode troca-la depois.
            </p>
            <label className="agent-form-field">
              Nova senha
              <input
                type="text"
                value={resetPassword}
                onChange={(event) => setResetPassword(event.target.value)}
                placeholder="Minimo 8 caracteres"
                minLength={8}
                required
              />
            </label>
            <footer className="incident-detail-actions">
              <button type="submit" className="primary-action" disabled={saving}>
                {saving ? "Salvando..." : "Redefinir senha"}
              </button>
              <button type="button" className="secondary-action" onClick={() => setResetFor(null)}>
                Cancelar
              </button>
            </footer>
          </form>
        </div>
      )}
    </section>
  );
}

function WeatherAnalysisPanel() {
  const [weather, setWeather] = useState(null);
  const [loading, setLoading] = useState(true);
  const [weatherError, setWeatherError] = useState("");

  async function loadWeather() {
    setLoading(true);
    setWeatherError("");

    try {
      const data = await request("/api/weather/balneario-camboriu");
      setWeather(data);
    } catch (error) {
      setWeatherError("Nao foi possivel atualizar a analise climatica.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadWeather();
  }, []);

  if (loading && !weather) {
    return (
      <section className="climate-panel empty-state">
        <CloudRain size={42} />
        <h2>Carregando analise climatica</h2>
        <p>Buscando previsao horaria e calculando risco operacional para Balneario Camboriu.</p>
      </section>
    );
  }

  if (!weather) {
    return (
      <section className="climate-panel empty-state">
        <ShieldAlert size={42} />
        <h2>Analise indisponivel</h2>
        <p>{weatherError}</p>
        <button className="secondary-action" onClick={loadWeather}>
          <RefreshCw size={18} />
          Tentar novamente
        </button>
      </section>
    );
  }

  const maxRain = Math.max(...weather.hourly.map((hour) => hour.rain), 1);
  const maxGust = Math.max(...weather.hourly.map((hour) => hour.gust), 1);
  const rainPressure = Math.min((Number(weather.totals.rain24h) / 80) * 100, 100);
  const windPressure = Math.min((Number(weather.totals.maxGust) / 90) * 100, 100);
  const humidityPressure = Math.min(Number(weather.current.humidity), 100);
  const riskRotation = Math.min(Math.max(Number(weather.riskScore), 0), 100) * 1.8 - 90;
  const cptecValidForecasts = (weather.sources?.cptecForecast?.forecasts || []).filter(
    (forecast) => forecast.date && forecast.date !== "null" && !Number.isNaN(new Date(`${forecast.date}T12:00:00`).getTime())
  );

  return (
    <section className="climate-panel">
      <div className="panel-heading">
        <div>
          <span className="eyebrow">Balneario Camboriu</span>
          <h2>Analise climatica operacional</h2>
        </div>
        <button className="icon-action" onClick={loadWeather} title="Atualizar analise">
          <RefreshCw size={18} />
        </button>
      </div>

      {weatherError && <div className="inline-warning">{weatherError}</div>}

      <section className="climate-visual-board">
        <article className={`risk-gauge-card ${weather.riskLevel}`}>
          <div>
            <span>Indice de risco operacional</span>
            <strong>{weather.riskScore}</strong>
            <p>{weather.riskText}</p>
          </div>
          <div className="risk-gauge" style={{ "--risk-rotation": `${riskRotation}deg` }}>
            <i />
            <b />
            <span>0</span>
            <em>100</em>
          </div>
        </article>

        <div className="climate-meter-grid">
          <article>
            <CloudRain size={22} />
            <div>
              <span>Chuva acumulada 24h</span>
              <strong>{weather.totals.rain24h} mm</strong>
              <p>Pico horario {weather.totals.maxHourlyRain} mm</p>
            </div>
            <i><b style={{ width: `${rainPressure}%` }} /></i>
          </article>
          <article>
            <Siren size={22} />
            <div>
              <span>Pressao de vento</span>
              <strong>{weather.totals.maxGust} km/h</strong>
              <p>{formatWeatherTime(weather.totals.peakGustTime)}</p>
            </div>
            <i><b style={{ width: `${windPressure}%` }} /></i>
          </article>
          <article>
            <Thermometer size={22} />
            <div>
              <span>Condicao atual</span>
              <strong>{Math.round(weather.current.temperature)}°C</strong>
              <p>Umidade {weather.current.humidity}%</p>
            </div>
            <i><b style={{ width: `${humidityPressure}%` }} /></i>
          </article>
        </div>
      </section>

      <div className="climate-summary">
        <article className={`risk-card ${weather.riskLevel}`}>
          <span>Indice de risco</span>
          <strong>{weather.riskScore}</strong>
          <p>{weather.riskText}</p>
        </article>
        <article>
          <CloudRain size={22} />
          <span>Chuva em 24h</span>
          <strong>{weather.totals.rain24h} mm</strong>
          <p>Pico horario: {weather.totals.maxHourlyRain} mm</p>
        </article>
        <article>
          <Siren size={22} />
          <span>Rajada maxima</span>
          <strong>{weather.totals.maxGust} km/h</strong>
          <p>Maior janela: {formatWeatherTime(weather.totals.peakGustTime)}</p>
        </article>
        <article>
          <Thermometer size={22} />
          <span>Agora</span>
          <strong>{Math.round(weather.current.temperature)}°C</strong>
          <p>Umidade {weather.current.humidity}%</p>
        </article>
      </div>

      <section className="analysis-card inmet-card">
        <header>
          <h3>Avisos meteorologicos INMET</h3>
          <span>
            {weather.inmetAlerts?.localCount || 0} local / {weather.inmetAlerts?.stateCount || 0} em SC
          </span>
        </header>
        {weather.inmetAlerts?.unavailable ? (
          <p className="muted-text">Nao foi possivel consultar os avisos do INMET neste momento.</p>
        ) : weather.inmetAlerts?.alerts?.length ? (
          <div className="inmet-alert-list">
            {weather.inmetAlerts.alerts.map((alert) => (
              <article className={`inmet-alert ${alert.level}${alert.affectsCity ? "" : " regional"}`} key={`${alert.id}-${alert.scope}`}>
                <div>
                  <span>{alert.affectsCity ? alert.scope : `${alert.scope} - nao inclui Balneario Camboriu`}</span>
                  <strong>{alert.title}</strong>
                  <small>{alert.severity} - {alert.startsAt} ate {alert.endsAt}</small>
                </div>
                <p>{alert.risks?.[0] || "Aviso ativo do INMET para acompanhamento operacional."}</p>
              </article>
            ))}
          </div>
        ) : (
          <p className="muted-text">Sem avisos ativos do INMET para Balneario Camboriu ou Santa Catarina.</p>
        )}
      </section>

      <section className="analysis-card official-sources-card">
        <header>
          <h3>Estacao e previsao oficial</h3>
          <span>INMET / CPTEC-INPE</span>
        </header>
        <div className="official-grid">
          <article className="station-card">
            <span>Estacao INMET mais proxima</span>
            {weather.sources?.inmetStation?.nearest ? (
              <>
                <strong>{weather.sources.inmetStation.nearest.name}</strong>
                <p>
                  {weather.sources.inmetStation.nearest.code} - {weather.sources.inmetStation.nearest.distanceKm} km de Balneario Camboriu
                </p>
                <small>{weather.sources.inmetStation.nearest.type} / {weather.sources.inmetStation.nearest.status}</small>
              </>
            ) : (
              <p className="muted-text">Cadastro de estacoes INMET indisponivel.</p>
            )}
          </article>

          <article className="forecast-card">
            <span>Previsao INMET</span>
            {weather.sources?.inmetForecast?.periods?.length ? (
              <div className="forecast-list">
                {weather.sources.inmetForecast.periods.slice(0, 4).map((period) => (
                  <div key={`${period.date}-${period.period}`}>
                    <strong>{formatForecastDate(period.date)} - {period.period}</strong>
                    <span>{period.resumo || "Sem resumo"}</span>
                    <small>{period.temp_min}°C a {period.temp_max}°C / vento {period.int_vento || "n/i"}</small>
                  </div>
                ))}
              </div>
            ) : (
              <p className="muted-text">Previsao INMET indisponivel para o municipio.</p>
            )}
          </article>

          <article className="forecast-card">
            <span>Previsao CPTEC/INPE</span>
            {cptecValidForecasts.length ? (
              <div className="forecast-list">
                {cptecValidForecasts.slice(0, 4).map((forecast) => (
                  <div key={forecast.date}>
                    <strong>{formatForecastDate(forecast.date)}</strong>
                    <span>{cptecConditionLabels[forecast.conditionCode] || forecast.conditionCode || "Sem codigo"}</span>
                    <small>{forecast.minTemperature}°C a {forecast.maxTemperature}°C / IUV {forecast.uvIndex}</small>
                  </div>
                ))}
              </div>
            ) : (
              <p className="muted-text">Previsao CPTEC indisponivel para Balneario Camboriu.</p>
            )}
          </article>
        </div>
      </section>

      <div className="climate-layout">
        <section className="analysis-card">
          <header>
            <h3>Analise para decisao</h3>
            <span>Atualizado {formatWeatherTime(weather.updatedAt)}</span>
          </header>
          <div className="recommendation-list">
            {weather.recommendations.map((item) => (
              <p key={item}>{item}</p>
            ))}
          </div>
        </section>

        <section className="analysis-card">
          <header>
            <h3>Horas de atencao</h3>
            <span>{weather.criticalHours.length || "Sem"} janela critica</span>
          </header>
          <div className="critical-hours">
            {weather.criticalHours.length ? weather.criticalHours.map((hour) => (
              <div key={hour.time}>
                <strong>{formatWeatherTime(hour.time)}</strong>
                <span>{hour.rain} mm</span>
                <span>{hour.gust} km/h</span>
              </div>
            )) : <p>Nenhuma hora critica detectada nas proximas 24h.</p>}
          </div>
        </section>
      </div>

      <section className="analysis-card weather-chart-card">
        <header>
          <h3>Proximas 24 horas</h3>
          <span>Chuva e rajada por horario</span>
        </header>
        <div className="weather-chart">
          {weather.hourly.map((hour) => (
            <div className="weather-bar" key={hour.time}>
              <div className="bar-track">
                <span className="rain-bar" style={{ height: `${Math.max(4, (hour.rain / maxRain) * 100)}%` }} />
                <span className="wind-bar" style={{ height: `${Math.max(4, (hour.gust / maxGust) * 100)}%` }} />
              </div>
              <small>{new Date(hour.time).getHours()}h</small>
            </div>
          ))}
        </div>
        <div className="chart-legend">
          <span><i className="rain-key" /> Chuva</span>
          <span><i className="wind-key" /> Rajada</span>
        </div>
      </section>

    </section>
  );
}

const noticeLevelLabels = {
  baixo: "Baixo",
  moderado: "Moderado",
  alto: "Alto",
  critico: "Critico"
};

function NoticesPanel() {
  const [notices, setNotices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [level, setLevel] = useState("moderado");
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState(null);

  async function loadNotices() {
    setLoading(true);
    setError("");

    try {
      const data = await request("/api/notices/all");
      setNotices(data);
    } catch {
      setError("Nao foi possivel carregar os avisos.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadNotices();
  }, []);

  async function handleSubmit(event) {
    event.preventDefault();
    if (!title.trim() || !message.trim() || submitting) return;

    setSubmitting(true);
    try {
      await request("/api/notices", {
        method: "POST",
        body: JSON.stringify({ title: title.trim(), message: message.trim(), level })
      });
      setTitle("");
      setMessage("");
      setLevel("moderado");
      await loadNotices();
    } catch {
      setError("Nao foi possivel publicar o aviso.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleActive(notice) {
    setBusyId(notice.id);
    try {
      await request(`/api/notices/${notice.id}`, {
        method: "PATCH",
        body: JSON.stringify({ active: !notice.active })
      });
      await loadNotices();
    } catch {
      setError("Nao foi possivel atualizar o aviso.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(notice) {
    if (!window.confirm(`Excluir o aviso "${notice.title}"?`)) return;

    setBusyId(notice.id);
    try {
      await request(`/api/notices/${notice.id}`, { method: "DELETE" });
      await loadNotices();
    } catch {
      setError("Nao foi possivel excluir o aviso.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="analysis-card notices-panel">
      <header>
        <h3>Avisos da Defesa Civil</h3>
        <span>Exibidos no app BC Digital</span>
      </header>

      {error && <div className="inline-warning">{error}</div>}

      <form className="notice-form" onSubmit={handleSubmit}>
        <input
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="Titulo do aviso"
          maxLength={140}
          required
        />
        <textarea
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          placeholder="Mensagem para os cidadaos..."
          maxLength={1000}
          rows={3}
          required
        />
        <div className="notice-form-actions">
          <select value={level} onChange={(event) => setLevel(event.target.value)}>
            {Object.entries(noticeLevelLabels).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
          <button className="primary-action" type="submit" disabled={submitting}>
            <Megaphone size={16} />
            {submitting ? "Publicando..." : "Publicar aviso"}
          </button>
        </div>
      </form>

      {loading ? (
        <p className="muted-text">Carregando avisos...</p>
      ) : notices.length ? (
        <div className="notice-list">
          {notices.map((notice) => (
            <article className={`notice-item ${notice.level} ${notice.active ? "" : "inactive"}`} key={notice.id}>
              <div>
                <span>{noticeLevelLabels[notice.level]} {!notice.active && "· inativo"}</span>
                <strong>{notice.title}</strong>
                <p>{notice.message}</p>
              </div>
              <div className="notice-item-actions">
                <button
                  className="icon-action"
                  onClick={() => handleToggleActive(notice)}
                  disabled={busyId === notice.id}
                  title={notice.active ? "Desativar" : "Ativar"}
                >
                  {notice.active ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
                <button
                  className="icon-action"
                  onClick={() => handleDelete(notice)}
                  disabled={busyId === notice.id}
                  title="Excluir"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <p className="muted-text">Nenhum aviso cadastrado ainda.</p>
      )}
    </section>
  );
}

const occurrenceTypeOptions = [
  "Alagamento recorrente",
  "Deslizamento ou encosta instavel",
  "Arvore com risco de queda",
  "Fio, poste ou energia eletrica",
  "Drenagem ou boca de lobo",
  "Via com risco",
  "Ressaca ou mare alta",
  "Outro risco climatico"
];

const officialOccurrenceTypeOptions = [
  "Alagamento",
  "Enchente",
  "Deslizamento",
  "Queda de arvore",
  "Fio eletrico solto",
  "Poste em risco",
  "Destelhamento",
  "Obstrucao de via",
  "Boca de lobo entupida",
  "Rio/corrego transbordando",
  "Mare alta/ressaca",
  "Estrutura com risco de queda",
  "Acumulo de lixo ou entulho agravando alagamento",
  "Outro"
];

const officialRiskOptions = ["Baixo", "Medio", "Alto", "Critico"];

const officialResponsibleAgencyOptions = [
  "Defesa Civil",
  "Bombeiros",
  "Guarda Municipal",
  "Transito",
  "Obras",
  "Limpeza Urbana",
  "Celesc/energia",
  "Samae/agua e esgoto",
  "Outro setor responsavel"
];

const perceivedUrgencyOptions = [
  ["baixa", "Baixa: precisa de vistoria preventiva"],
  ["media", "Media: causa transtorno ou pode piorar"],
  ["alta", "Alta: ha risco para pessoas, imoveis ou transito"],
  ["emergencia", "Emergencia: ha vitima, pessoa presa, fio energizado, incendio ou risco imediato"]
];

function CitizenOccurrenceForm() {
  const [step, setStep] = useState(1);
  const [form, setForm] = useState({
    description: "",
    citizenSelectedType: "",
    perceivedUrgency: "media",
    address: "",
    referencePoint: "",
    latitude: "",
    longitude: "",
    citizenName: "",
    citizenPhone: "",
    citizenEmail: "",
    isAnonymousPublicly: true,
    emergencyAcknowledged: false
  });
  const [photos, setPhotos] = useState([]);
  const [previews, setPreviews] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");

  function updateField(field, value) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  function useCurrentLocation() {
    if (!navigator.geolocation) {
      setError("Geolocalizacao indisponivel neste dispositivo.");
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        updateField("latitude", position.coords.latitude.toFixed(6));
        updateField("longitude", position.coords.longitude.toFixed(6));
        setError("");
      },
      () => setError("Nao foi possivel obter a localizacao. Informe o endereco ou marque manualmente.")
    );
  }

  function handlePhotos(event) {
    const selected = [...event.target.files].slice(0, 5);
    setPhotos(selected);
    previews.forEach((url) => URL.revokeObjectURL(url));
    setPreviews(selected.map((file) => URL.createObjectURL(file)));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");

    if (!form.description.trim()) {
      setError("Descreva o que esta acontecendo.");
      setStep(1);
      return;
    }

    if (!form.latitude && !form.longitude && !form.address.trim()) {
      setError("Informe GPS, coordenada manual ou endereco.");
      setStep(2);
      return;
    }

    if (!photos.length) {
      setError("Adicione ao menos uma foto da area de risco.");
      setStep(3);
      return;
    }

    if (!form.emergencyAcknowledged) {
      setError("Confirme a ciencia sobre chamadas de emergencia.");
      setStep(4);
      return;
    }

    const formData = new FormData();
    Object.entries(form).forEach(([key, value]) => formData.append(key, String(value)));
    formData.append("sourceChannel", "risk_area_app");
    photos.forEach((file) => formData.append("photos", file));

    setSubmitting(true);
    try {
      const response = await fetch("/api/climate-occurrences", {
        method: "POST",
        body: formData
      });
      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.error || "Nao foi possivel cadastrar a area de risco.");
      }
      setResult(data);
      setStep(5);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  if (result) {
    return (
      <main className="citizen-occurrence-screen">
        <section className="citizen-occurrence-card success">
          <CheckCircle2 size={42} />
          <h1>Area de risco cadastrada com sucesso</h1>
          <p>A equipe responsavel fara a triagem das informacoes e o ponto aparecera no mapa.</p>
          <strong>{result.protocolNumber}</strong>
          <span>Status inicial: {result.status}</span>
        </section>
      </main>
    );
  }

  return (
    <main className="citizen-occurrence-screen">
      <form className="citizen-occurrence-card" onSubmit={handleSubmit}>
        <header>
          <span className="eyebrow">Canal cidadao</span>
          <h1>Cadastrar area de risco</h1>
          <p>Informe o ponto com GPS, uma foto e uma descricao simples para que a Defesa Civil visualize a area no mapa.</p>
        </header>

        <div className="citizen-steps">
          {[1, 2, 3, 4].map((item) => (
            <button type="button" className={step === item ? "active" : ""} onClick={() => setStep(item)} key={item}>
              {item}
            </button>
          ))}
        </div>

        {error && <div className="inline-warning">{error}</div>}

        {step === 1 && (
          <section className="citizen-step-panel">
            <label>
              Tipo de risco
              <select value={form.citizenSelectedType} onChange={(event) => updateField("citizenSelectedType", event.target.value)}>
                <option value="">Classificar automaticamente</option>
                {occurrenceTypeOptions.map((option) => <option key={option} value={option}>{option}</option>)}
              </select>
            </label>
            <label>
              Descricao da area
              <textarea
                value={form.description}
                onChange={(event) => updateField("description", event.target.value)}
                placeholder="Descreva o risco. Exemplo: rua alaga sempre, encosta com rachadura, arvore inclinada, boca de lobo entupida..."
                rows={5}
                required
              />
            </label>
            <label>
              Urgencia percebida
              <select value={form.perceivedUrgency} onChange={(event) => updateField("perceivedUrgency", event.target.value)}>
                {perceivedUrgencyOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
          </section>
        )}

        {step === 2 && (
          <section className="citizen-step-panel">
            <button type="button" className="secondary-action" onClick={useCurrentLocation}>
              <Crosshair size={16} />
              Capturar GPS atual
            </button>
            <div className="coordinate-grid">
              <label>
                Latitude
                <input value={form.latitude} onChange={(event) => updateField("latitude", event.target.value)} placeholder="-26.990000" />
              </label>
              <label>
                Longitude
                <input value={form.longitude} onChange={(event) => updateField("longitude", event.target.value)} placeholder="-48.635000" />
              </label>
            </div>
            <label>
              Endereco ou ponto de referencia
              <input value={form.address} onChange={(event) => updateField("address", event.target.value)} placeholder="Rua, numero, bairro ou referencia" />
            </label>
            <label>
              Complemento/referencia
              <input value={form.referencePoint} onChange={(event) => updateField("referencePoint", event.target.value)} placeholder="Proximo a..." />
            </label>
          </section>
        )}

        {step === 3 && (
          <section className="citizen-step-panel">
            <label>
              Foto da area de risco
              <input type="file" accept="image/jpeg,image/png,image/webp" multiple required onChange={handlePhotos} />
            </label>
            <p className="muted-text">Envie pelo menos uma foto. Voce pode anexar ate 5 imagens.</p>
            <div className="citizen-photo-preview">
              {previews.map((url) => <img src={url} alt="Preview" key={url} />)}
            </div>
          </section>
        )}

        {step === 4 && (
          <section className="citizen-step-panel">
            <div className="emergency-advice">Em caso de risco imediato a vida, ligue 193, 199 ou 192.</div>
            <label>
              Nome
              <input value={form.citizenName} onChange={(event) => updateField("citizenName", event.target.value)} />
            </label>
            <label>
              Telefone
              <input value={form.citizenPhone} onChange={(event) => updateField("citizenPhone", event.target.value)} />
            </label>
            <label>
              E-mail
              <input value={form.citizenEmail} onChange={(event) => updateField("citizenEmail", event.target.value)} />
            </label>
            <label className="inline-check">
              <input type="checkbox" checked={form.isAnonymousPublicly} onChange={(event) => updateField("isAnonymousPublicly", event.target.checked)} />
              Nao quero me identificar publicamente
            </label>
            <label className="inline-check">
              <input type="checkbox" checked={form.emergencyAcknowledged} onChange={(event) => updateField("emergencyAcknowledged", event.target.checked)} />
              Estou ciente de que risco imediato deve ser comunicado por telefone de emergencia.
            </label>
          </section>
        )}

        <footer className="citizen-form-actions">
          {step > 1 && <button type="button" className="secondary-action" onClick={() => setStep((current) => current - 1)}>Voltar</button>}
          {step < 4 ? (
            <button type="button" className="primary-action" onClick={() => setStep((current) => current + 1)}>Continuar</button>
          ) : (
            <button type="submit" className="primary-action" disabled={submitting}>
              {submitting ? "Enviando..." : "Cadastrar area de risco"}
            </button>
          )}
        </footer>
      </form>
    </main>
  );
}

function YouTubeLivePlayer({ videoId, title, autoplay = false, muted = true, height = 260 }) {
  const params = new URLSearchParams({
    autoplay: autoplay ? "1" : "0",
    mute: muted ? "1" : "0",
    playsinline: "1"
  });

  return (
    <iframe
      className="youtube-live-player"
      title={title || "Transmissao ao vivo"}
      src={`https://www.youtube.com/embed/${videoId}?${params.toString()}`}
      height={height}
      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
      allowFullScreen
    />
  );
}

function CamerasBCPanel() {
  const [liveCards, setLiveCards] = useState([]);
  const [youtubeUrl, setYoutubeUrl] = useState("");
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");

  async function loadCamerasModule() {
    setLoading(true);
    try {
      const lives = await request("/api/cameras/live");
      setLiveCards(lives);
      setMessage("");
    } catch (err) {
      setMessage(err.message || "Nao foi possivel carregar as lives dos canais configurados.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadCamerasModule();
  }, []);

  async function refreshLives() {
    setLoading(true);
    setMessage("");
    try {
      const lives = await request("/api/cameras/live");
      setLiveCards(lives);
    } catch (err) {
      setMessage(err.message || "Falha ao atualizar as lives.");
      setLoading(false);
      return;
    }
    setLoading(false);
  }

  async function hideLive(live) {
    try {
      await request(`/api/cameras/live/${live.videoId}`, { method: "DELETE" });
      setLiveCards((current) => current.filter((item) => item.videoId !== live.videoId));
    } catch (err) {
      setMessage(err.message || "Nao foi possivel excluir o card.");
    }
  }

  async function addLive(event) {
    event.preventDefault();
    const trimmedUrl = youtubeUrl.trim();
    if (!trimmedUrl) {
      setMessage("Cole o link do video ao vivo do YouTube.");
      return;
    }
    setLoading(true);
    setMessage("");
    try {
      await request("/api/cameras/live", {
        method: "POST",
        body: JSON.stringify({ youtubeUrl: trimmedUrl })
      });
      setYoutubeUrl("");
      const lives = await request("/api/cameras/live");
      setLiveCards(lives);
    } catch (err) {
      setMessage(err.message || "Nao foi possivel inserir a live.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="cameras-panel">
      <header className="cameras-toolbar">
        <div>
          <span className="eyebrow">Canais monitorados</span>
          <h2>Cameras de BC ao vivo</h2>
        </div>
        <div className="camera-toolbar-actions">
          <form className="camera-add-form" onSubmit={addLive}>
            <input
              value={youtubeUrl}
              onChange={(event) => setYoutubeUrl(event.target.value)}
              placeholder="Cole o link da live do YouTube"
            />
            <button type="submit" className="primary-action" disabled={loading}>
              Adicionar
            </button>
          </form>
          <button type="button" className="secondary-action" onClick={refreshLives} disabled={loading}>
            <RefreshCw size={16} />
            Atualizar
          </button>
        </div>
      </header>

      {message && <div className="inline-warning compact">{message}</div>}

      <div className="camera-result-grid live-card-grid">
        {liveCards.length ? liveCards.map((live) => (
          <article className="camera-result-card live-camera-card" key={live.videoId}>
            <button type="button" className="camera-card-delete" onClick={() => hideLive(live)} title="Excluir card">
              <X size={15} />
            </button>
            {live.isEmbeddable === false ? (
              <div className="camera-embed-warning">
                <p>Esta transmissao nao permite visualizacao incorporada.</p>
                <a className="primary-action" href={live.youtubeUrl} target="_blank" rel="noreferrer">Abrir no YouTube</a>
              </div>
            ) : (
              <YouTubeLivePlayer videoId={live.videoId} title={live.title} autoplay muted height={230} />
            )}
            <div>
              <span className="camera-status aprovado">ao vivo</span>
              <h3>{live.title || "Transmissao ao vivo"}</h3>
              <p>{live.channelTitle || "Canal monitorado"}</p>
            </div>
          </article>
        )) : <p className="muted-text">{loading ? "Carregando lives..." : "Nenhuma live ativa de Balneario Camboriu nos canais monitorados."}</p>}
      </div>
    </section>
  );
}

function ClimateOccurrenceMapPanel({ standalone = false } = {}) {
  const [occurrences, setOccurrences] = useState([]);
  const [mapItems, setMapItems] = useState([]);
  const [selected, setSelected] = useState(null);
  const [approvedDetail, setApprovedDetail] = useState(null);
  const [selectedTriage, setSelectedTriage] = useState(null);
  const [filters, setFilters] = useState({ riskLevel: "" });
  const [loading, setLoading] = useState(true);
  const [triageDraft, setTriageDraft] = useState({
    riskLevel: "",
    occurrenceType: "",
    operatorNote: "",
    affectedRadiusM: "",
  });
  const [rejectModalOpen, setRejectModalOpen] = useState(false);
  const [rejectionReason, setRejectionReason] = useState("");
  const [triageError, setTriageError] = useState("");
  const [triageSaving, setTriageSaving] = useState(false);
  const [mapReady, setMapReady] = useState(false);
  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const markersLayerRef = useRef(null);
  const markersByIdRef = useRef(new Map());

  async function loadOccurrences() {
    setLoading(true);
    const query = new URLSearchParams(Object.entries(filters).filter(([_key, value]) => value));
    try {
      const [list, map] = await Promise.all([
        request(`/api/climate-occurrences?${query.toString()}`),
        request(`/api/climate-occurrences/map?${query.toString()}`)
      ]);
      setOccurrences(list);
      setMapItems(map);
      setSelected((current) => current ? list.find((item) => item.id === current.id) || null : null);
      setSelectedTriage((current) => current ? list.find((item) => item.id === current.id && isPendingTriageStatus(item.status)) || null : null);
    } catch {
      setOccurrences([]);
      setMapItems([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadOccurrences();
  }, [filters.riskLevel]);

  useEffect(() => {
    if (!selectedTriage) {
      setTriageError("");
      return;
    }
    setTriageDraft({
      riskLevel: selectedTriage.riskLevel || "",
      occurrenceType: selectedTriage.finalOccurrenceType || selectedTriage.autoOccurrenceType || "",
      operatorNote: selectedTriage.publicNotes || selectedTriage.internalNotes || "",
      affectedRadiusM: selectedTriage.affectedRadiusM || "",
    });
    setRejectionReason("");
    setTriageError("");
  }, [selectedTriage?.id]);

  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) {
      return;
    }

    const map = L.map(mapContainerRef.current, {
      zoomControl: true,
      scrollWheelZoom: true,
      doubleClickZoom: true,
      preferCanvas: true
    }).setView(balnearioCamboriuMapCenter, 13);

    L.tileLayer(mapTileUrl, {
      attribution: mapTileAttribution,
      maxZoom: 19
    }).addTo(map);

    markersLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;
    setMapReady(true);

    return () => {
      map.remove();
      mapRef.current = null;
      markersLayerRef.current = null;
      markersByIdRef.current = new Map();
    };
  }, []);

  async function selectOccurrence(item) {
    setSelected(item);
    const marker = markersByIdRef.current.get(item.id);
    if (marker && mapRef.current) {
      marker.setPopupContent(renderOccurrencePopup(item));
      marker.openPopup();
      mapRef.current.flyTo(marker.getLatLng(), Math.max(mapRef.current.getZoom(), 16), {
        animate: true,
        duration: 0.45
      });
    }

    try {
      const occurrence = await request(`/api/climate-occurrences/${item.id}`);
      setSelected(occurrence);
      const updatedMarker = markersByIdRef.current.get(item.id);
      if (updatedMarker) {
        updatedMarker.setPopupContent(renderOccurrencePopup(occurrence));
        updatedMarker.openPopup();
      }
    } catch {
      setSelected(item);
    }
  }

  useEffect(() => {
    if (!mapReady || !mapRef.current || !markersLayerRef.current) {
      return;
    }

    const map = mapRef.current;
    const markersLayer = markersLayerRef.current;
    markersLayer.clearLayers();

    const bounds = [];
    const markersById = new Map();

    mapItems.forEach((item) => {
      const coordinates = parseCoordinates(item);
      if (!coordinates) {
        return;
      }

      const marker = L.marker(coordinates, {
        icon: createRiskPinIcon(item.risk_level || item.riskLevel, item.status)
      });
      const radiusMeters = Number(item.affected_radius_m || item.affectedRadiusM);

      marker.bindPopup(renderOccurrencePopup(item), {
        maxWidth: 320,
        minWidth: 240,
        closeButton: true,
        autoPan: true
      });

      marker.bindTooltip(item.protocol_number || item.protocolNumber || "Area de risco", {
        direction: "top",
        offset: [0, -12],
        opacity: 0.95,
        sticky: true
      });

      marker.on("click", () => {
        selectOccurrence(occurrences.find((occurrence) => occurrence.id === item.id) || item);
      });

      marker.addTo(markersLayer);
      if (Number.isFinite(radiusMeters) && radiusMeters > 0) {
        L.circle(coordinates, {
          radius: radiusMeters,
          color: riskMapColor(item.risk_level || item.riskLevel),
          fillColor: riskMapColor(item.risk_level || item.riskLevel),
          fillOpacity: 0.14,
          opacity: 0.55,
          weight: 2
        }).addTo(markersLayer);
      }
      markersById.set(item.id, marker);
      bounds.push(coordinates);
    });

    markersByIdRef.current = markersById;

    if (bounds.length === 1) {
      map.setView(bounds[0], 15);
    } else if (bounds.length > 1) {
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 16 });
    }
  }, [mapItems, mapReady, occurrences]);

  useEffect(() => {
    if (!mapRef.current || !selected?.id) {
      return;
    }

    const marker = markersByIdRef.current.get(selected.id);
    if (!marker) {
      return;
    }

    mapRef.current.panTo(marker.getLatLng(), { animate: true, duration: 0.5 });
  }, [selected?.id]);

  function openDetachedMap() {
    window.open(`${window.location.origin}/admin/mapa-risco`, "_blank", "noopener,noreferrer");
  }

  async function approveSelectedOccurrence() {
    if (!selectedTriage) return;
    setTriageError("");

    if (!triageDraft.riskLevel) {
      setTriageError("Informe o nivel de risco antes de aprovar.");
      return;
    }
    if (!triageDraft.occurrenceType) {
      setTriageError("Informe o tipo de ocorrencia antes de aprovar.");
      return;
    }
    if (!selectedTriage.latitude || !selectedTriage.longitude) {
      setTriageError("Ocorrencia sem GPS valido nao pode ir para o mapa.");
      return;
    }

    setTriageSaving(true);
    try {
      const updated = await request(`/api/climate-occurrences/${selectedTriage.id}/approve`, {
        method: "POST",
        body: JSON.stringify({
          riskLevel: triageDraft.riskLevel,
          occurrenceType: triageDraft.occurrenceType,
          operatorNote: triageDraft.operatorNote,
          affectedRadiusM: triageDraft.affectedRadiusM,
        })
      });
      setSelected(updated);
      setSelectedTriage(null);
      await loadOccurrences();
    } catch (err) {
      setTriageError(err.message || "Nao foi possivel aprovar a ocorrencia.");
    } finally {
      setTriageSaving(false);
    }
  }

  async function openApprovedDetail(item) {
    setApprovedDetail(item);
    try {
      setApprovedDetail(await request(`/api/climate-occurrences/${item.id}`));
    } catch {
      setApprovedDetail(item);
    }
  }

  async function selectTriageOccurrence(item) {
    setSelectedTriage(item);
    setTriageError("");
    try {
      setSelectedTriage(await request(`/api/climate-occurrences/${item.id}`));
    } catch {
      setSelectedTriage(item);
    }
  }

  async function rejectSelectedOccurrence() {
    if (!selectedTriage) return;
    setTriageError("");

    if (!rejectionReason.trim()) {
      setTriageError("Informe o motivo da rejeicao.");
      return;
    }

    setTriageSaving(true);
    try {
      await request(`/api/climate-occurrences/${selectedTriage.id}/reject`, {
        method: "POST",
        body: JSON.stringify({ reason: rejectionReason.trim() })
      });
      setSelectedTriage(null);
      setRejectModalOpen(false);
      setRejectionReason("");
      await loadOccurrences();
    } catch (err) {
      setTriageError(err.message || "Nao foi possivel rejeitar a ocorrencia.");
    } finally {
      setTriageSaving(false);
    }
  }

  const pendingOccurrences = occurrences.filter((item) => isPendingTriageStatus(item.status));
  const publishedOccurrences = occurrences.filter((item) => isPublishedMapStatus(item.status));

  return (
    <section className={`occurrence-map-panel ${standalone ? "standalone" : ""}`}>
      <div className="occurrence-filters">
        <div className="risk-filter-bar" role="tablist" aria-label="Filtrar ocorrencias por risco">
          {riskFilterOptions.map((option) => (
            <button
              key={option.value || "all"}
              type="button"
              className={`risk-filter-pill ${option.value ? String(option.value).toLowerCase() : "all"} ${filters.riskLevel === option.value ? "active" : ""}`}
              onClick={() => setFilters((current) => ({ ...current, riskLevel: option.value }))}
              aria-pressed={filters.riskLevel === option.value}
            >
              {option.label}
            </button>
          ))}
        </div>
        <div className="map-action-bar">
          {!standalone && (
            <button type="button" className="secondary-action" onClick={openDetachedMap}>
              <ExternalLink size={16} />
              Abrir mapa
            </button>
          )}
        </div>
      </div>

      <div className="occurrence-map-layout">
        <div className="occurrence-map-stage">
          <section ref={mapContainerRef} className="occurrence-map-surface" aria-label="Mapa de Balneario Camboriu" />
          {loading && <div className="map-loading-overlay">Carregando pontos no mapa...</div>}
        </div>

        <aside className="occurrence-side-list">
          <header>
            <strong>{loading ? "Carregando..." : `${publishedOccurrences.length} aprovadas`}</strong>
            <button className="icon-action" onClick={loadOccurrences} title="Atualizar">
              <RefreshCw size={16} />
            </button>
          </header>
          <div>
            <div className="occurrence-list-section">
              <span>Ocorrencias aprovadas</span>
              {publishedOccurrences.length ? publishedOccurrences.map((item) => (
                <button
                  type="button"
                  className={`occurrence-list-item ${approvedDetail?.id === item.id ? "active" : ""}`}
                  onClick={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    openApprovedDetail(item);
                  }}
                  key={item.id}
                >
                  <span className="occurrence-card-topline">
                    <span className={`risk-chip ${String(item.riskLevel || "").toLowerCase()}`}>{item.riskLevel || "n/i"}</span>
                    <span className="occurrence-card-open-icon" title="Abrir descricao">
                      <Eye size={15} />
                    </span>
                  </span>
                  <strong>{item.protocolNumber}</strong>
                  <p>{item.finalOccurrenceType || item.autoOccurrenceType}</p>
                  <small>{item.description || item.neighborhood || item.address || "Sem descricao"}</small>
                </button>
              )) : <p className="muted-text">Nenhuma ocorrencia publicada.</p>}
            </div>
          </div>
        </aside>
      </div>

      <section className="map-triage-board">
        <aside className="triage-queue-column">
          <header>
            <span className="eyebrow">Requisicoes recebidas</span>
            <h3>{pendingOccurrences.length} pendentes de aprovacao</h3>
          </header>
          <div>
            {pendingOccurrences.length ? pendingOccurrences.map((item) => (
              <button className={`occurrence-list-item pending ${selectedTriage?.id === item.id ? "active" : ""}`} onClick={() => selectTriageOccurrence(item)} key={item.id}>
                <strong>{item.protocolNumber}</strong>
                <p>{item.finalOccurrenceType || item.autoOccurrenceType}</p>
                <small>{item.neighborhood || item.address || "Sem bairro"} - {item.createdAt ? new Date(`${item.createdAt}Z`).toLocaleString("pt-BR") : item.status}</small>
              </button>
            )) : <p className="muted-text">Nenhuma requisicao aguardando triagem.</p>}
          </div>
        </aside>

        <section className="triage-operator-column">
          {selectedTriage ? (
            <>
              <header>
                <div>
                  <span className="eyebrow">{selectedTriage.protocolNumber}</span>
                  <h3>{selectedTriage.finalOccurrenceType || selectedTriage.autoOccurrenceType || "Triagem da ocorrencia"}</h3>
                </div>
                <span className="triage-status-pill">{selectedTriage.status}</span>
              </header>
              <p>{selectedTriage.description}</p>
              <div className="occurrence-detail-grid">
                <div><span>Endereco</span><strong>{selectedTriage.address || selectedTriage.referencePoint || "Nao informado"}</strong></div>
                <div><span>GPS</span><strong>{selectedTriage.latitude && selectedTriage.longitude ? `${selectedTriage.latitude}, ${selectedTriage.longitude}` : "Nao informado"}</strong></div>
                <div><span>Contato</span><strong>{selectedTriage.isAnonymousPublicly ? "Oculto publicamente" : selectedTriage.citizenName || "Nao informado"}</strong></div>
                <div><span>Telefone</span><strong>{selectedTriage.citizenPhone || "Nao informado"}</strong></div>
                <div><span>Envio</span><strong>{selectedTriage.createdAt ? new Date(`${selectedTriage.createdAt}Z`).toLocaleString("pt-BR") : "Nao informado"}</strong></div>
              </div>
              {selectedTriage.photos?.length ? (
                <div className="occurrence-photo-strip">
                  {selectedTriage.photos.map((photo) => <img src={photo.fileUrl} alt="Ocorrencia" key={photo.id} />)}
                </div>
              ) : <p className="muted-text">Sem fotos anexadas.</p>}

              <div className="occurrence-triage-grid compact">
                <label>
                  Nivel de risco
                  <select value={triageDraft.riskLevel} onChange={(event) => setTriageDraft((current) => ({ ...current, riskLevel: event.target.value }))}>
                    <option value="">Selecionar risco</option>
                    {officialRiskOptions.map((risk) => <option key={risk} value={risk}>{risk}</option>)}
                  </select>
                </label>
                <label>
                  Raio afetado (metros)
                  <input
                    type="number"
                    min="0"
                    step="10"
                    value={triageDraft.affectedRadiusM}
                    onChange={(event) => setTriageDraft((current) => ({ ...current, affectedRadiusM: event.target.value }))}
                    placeholder="Ex.: 150"
                  />
                </label>
              </div>
              <label className="triage-textarea-field">
                Observacao do operador
                <textarea
                  value={triageDraft.operatorNote}
                  onChange={(event) => setTriageDraft((current) => ({ ...current, operatorNote: event.target.value }))}
                  rows={3}
                  placeholder="Observacao que aparecera no card do pin."
                />
              </label>
              <div className="occurrence-triage-grid compact">
                <label>
                  Tipo de ocorrencia
                  <select value={triageDraft.occurrenceType} onChange={(event) => setTriageDraft((current) => ({ ...current, occurrenceType: event.target.value }))}>
                    <option value="">Selecionar tipo</option>
                    {officialOccurrenceTypeOptions.map((type) => <option key={type} value={type}>{type}</option>)}
                  </select>
                </label>
              </div>
              {triageError && <div className="inline-warning compact">{triageError}</div>}
              <div className="occurrence-triage-actions">
                <button type="button" className="primary-action" onClick={approveSelectedOccurrence} disabled={triageSaving}>
                  Aprovar no mapa
                </button>
                <button type="button" className="secondary-action danger" onClick={() => setRejectModalOpen(true)} disabled={triageSaving}>
                  Rejeitar
                </button>
              </div>
            </>
          ) : (
            <div className="triage-empty-state">
              <ShieldAlert size={32} />
              <h3>Selecione uma requisicao</h3>
              <p>Escolha uma ocorrencia pendente na coluna ao lado para classificar e aprovar no mapa.</p>
            </div>
          )}
        </section>
      </section>

      {approvedDetail && (
        <div className="incident-detail-overlay" onClick={() => setApprovedDetail(null)}>
          <section className="incident-detail-modal" onClick={(event) => event.stopPropagation()}>
            <header>
              <div>
                <span className="eyebrow">{approvedDetail.protocolNumber}</span>
                <h2>{approvedDetail.finalOccurrenceType || approvedDetail.autoOccurrenceType || "Ocorrencia aprovada"}</h2>
              </div>
              <button className="icon-action" onClick={() => setApprovedDetail(null)} title="Fechar">
                <X size={16} />
              </button>
            </header>
            <p>{approvedDetail.description}</p>
            <div className="incident-detail-grid">
              <div><span>Risco</span><strong>{approvedDetail.riskLevel || "Nao informado"}</strong></div>
              <div><span>Status</span><strong>{approvedDetail.status}</strong></div>
              <div><span>GPS</span><strong>{approvedDetail.latitude && approvedDetail.longitude ? `${approvedDetail.latitude}, ${approvedDetail.longitude}` : "Nao informado"}</strong></div>
              <div><span>Endereco</span><strong>{approvedDetail.address || approvedDetail.referencePoint || "Nao informado"}</strong></div>
              <div><span>Raio afetado</span><strong>{approvedDetail.affectedRadiusM ? `${approvedDetail.affectedRadiusM} m` : "Nao informado"}</strong></div>
              <div><span>Aprovado por</span><strong>{approvedDetail.approvedBy || "Nao informado"}</strong></div>
            </div>
            {approvedDetail.publicNotes && (
              <section className="incident-detail-section">
                <h3>Observacao do operador</h3>
                <p>{approvedDetail.publicNotes}</p>
              </section>
            )}
            {approvedDetail.photos?.length ? (
              <section className="incident-detail-section">
                <h3>Fotos</h3>
                <div className="detail-photo-grid">
                  {approvedDetail.photos.map((photo) => <img src={photo.fileUrl} alt="Ocorrencia" key={photo.id} />)}
                </div>
              </section>
            ) : <p className="muted-text">Sem fotos anexadas.</p>}
          </section>
        </div>
      )}

      {rejectModalOpen && selectedTriage && (
        <div className="incident-detail-overlay">
          <section className="rejection-modal">
            <header>
              <div>
                <span className="eyebrow">{selectedTriage.protocolNumber}</span>
                <h3>Motivo da rejeicao</h3>
              </div>
            </header>
            <textarea value={rejectionReason} onChange={(event) => setRejectionReason(event.target.value)} rows={4} placeholder="Descreva por que esta requisicao sera rejeitada." />
            {triageError && <div className="inline-warning compact">{triageError}</div>}
            <div className="occurrence-triage-actions">
              <button type="button" className="secondary-action" onClick={() => { setRejectModalOpen(false); setRejectionReason(""); }}>
                Cancelar
              </button>
              <button type="button" className="secondary-action danger" onClick={rejectSelectedOccurrence} disabled={triageSaving}>
                Confirmar rejeicao
              </button>
            </div>
          </section>
        </div>
      )}
    </section>
  );
}

function Dashboard({ currentUser, username, onSessionExpired }) {
  const [incidents, setIncidents] = useState([]);
  const [messages, setMessages] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [activePage, setActivePage] = useState("dashboard");
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");

  const activeIdRef = useRef(activeId);
  activeIdRef.current = activeId;

  async function loadIncidents() {
    const data = await request("/api/incidents");
    setIncidents(data);
    setActiveId((current) => current ?? data.find((incident) => incident.status === "triage")?.id ?? data[0]?.id ?? null);
  }

  async function handleLogout() {
    await request("/api/auth/logout", { method: "POST" }).catch(() => {});
    onSessionExpired();
  }

  useEffect(() => {
    socket.connect();

    return () => {
      socket.disconnect();
    };
  }, []);

  useEffect(() => {
    loadIncidents().catch((err) => {
      if (err.status === 401) {
        onSessionExpired();
        return;
      }
      setError("Nao foi possivel carregar os chamados.");
    });

    socket.on("incident:created", (incident) => {
      setIncidents((prev) => {
        if (prev.some((i) => i.id === incident.id)) return prev;
        return [incident, ...prev];
      });
      setActiveId((current) => current ?? incident.id);
    });

    socket.on("incident:updated", (updated) => {
      setIncidents((prev) => prev.map((i) => i.id === updated.id ? updated : i));
    });

    socket.on("message:created", (message) => {
      if (message.incidentId === activeIdRef.current) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === message.id)) return prev;
          return [...prev, message];
        });
      }
    });

    return () => {
      socket.off("incident:created");
      socket.off("incident:updated");
      socket.off("message:created");
    };
  }, []);

  useEffect(() => {
    if (!activeId) {
      setMessages([]);
      return;
    }

    request(`/api/incidents/${activeId}/messages`)
      .then(setMessages)
      .catch(() => setError("Nao foi possivel carregar o chat."));

    socket.emit("join:incident", activeId);
    return () => socket.emit("leave:incident", activeId);
  }, [activeId]);

  const activeIncident = useMemo(
    () => incidents.find((incident) => incident.id === activeId),
    [activeId, incidents]
  );

  const triageIncidents = incidents.filter((incident) => incident.status === "triage");
  const openIncidents = incidents.filter((incident) => incident.status !== "triage");
  const criticalCount = incidents.filter((incident) => incident.priority === "critica").length;

  async function handleSend(event, imageFile = null) {
    event.preventDefault();
    if ((!draft.trim() && !imageFile) || !activeId) return;

    if (imageFile) {
      const formData = new FormData();
      formData.append("sender", "operador");
      formData.append("text", draft.trim());
      formData.append("image", imageFile);
      const res = await fetch(`/api/incidents/${activeId}/messages/image`, { method: "POST", body: formData });
      if (!res.ok) throw new Error("Falha ao enviar imagem.");
    } else {
      await request(`/api/incidents/${activeId}/messages`, {
        method: "POST",
        body: JSON.stringify({ sender: "operador", text: draft.trim() })
      });
    }

    setDraft("");
  }

  async function handleConfirmEmergency({ priority, assignedTeam, description, finalClassification }) {
    if (!activeIncident) {
      return;
    }

    await request(`/api/incidents/${activeIncident.id}/classification`, {
      method: "PATCH",
      body: JSON.stringify({ finalClassification })
    });

    await request(`/api/incidents/${activeIncident.id}`, {
      method: "PATCH",
      body: JSON.stringify({
        status: "open",
        priority,
        emergencyType: finalClassification?.ocorrencia || activeIncident.emergencyType,
        assignedTeam,
        notes: description
      })
    });
    await request(`/api/incidents/${activeIncident.id}/messages`, {
      method: "POST",
      body: JSON.stringify({
        sender: "operador",
        text: `Chamado confirmado como emergencia (${priorityLabels[priority]}) e encaminhado para ${assignedTeam}. ${description}`
      })
    });
    await loadIncidents();
    setActivePage("kanban");
  }

  async function handleCloseAsNotEmergency() {
    if (!activeIncident) {
      return;
    }

    await request(`/api/incidents/${activeIncident.id}`, {
      method: "PATCH",
      body: JSON.stringify({
        status: "resolved",
        emergencyType: "Nao e emergencia",
        assignedTeam: "Atendimento Defesa Civil",
        notes: "Chamado atendido na triagem e encerrado sem despacho de equipe."
      })
    });
    await request(`/api/incidents/${activeIncident.id}/messages`, {
      method: "POST",
      body: JSON.stringify({
        sender: "operador",
        text: "Chamado atendido pela Defesa Civil. A situacao nao foi classificada como emergencia e sera encerrada."
      })
    });
    await loadIncidents();
    setActivePage("kanban");
  }

  async function handleMove(id, status) {
    await request(`/api/incidents/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ status })
    });
    await loadIncidents();
  }

  return (
    <main className="app-shell">
      <header className={`topbar ${activePage === "occurrenceMap" ? "topbar-map" : ""}`}>
        <div className="project-header-brand">
          <div className="project-header-logos" aria-label="Governo e Prefeitura de Balneario Camboriu">
            <img src={logoGoverno} alt="Governo" />
            <img src={logoPrefeitura} alt="Prefeitura de Balneario Camboriu" />
          </div>
          <div>
            <strong>Painel Defesa Civil</strong>
            <span>Balneario Camboriu - BC Digital</span>
          </div>
        </div>
        <div className="project-header-context">
          <span className="eyebrow">{pages[activePage].eyebrow}</span>
          <h1>{pages[activePage].title}</h1>
        </div>
        <button className="project-header-user" onClick={handleLogout} title="Sair do painel" type="button">
          <LogOut size={16} />
          <span>{username}</span>
        </button>
      </header>

      <SideMenu
        activePage={activePage}
        onNavigate={setActivePage}
        username={currentUser?.name || username}
        isAdmin={currentUser?.role === "admin"}
        onLogout={handleLogout}
      />

      <section className="page-shell">
        {error && <div className="error-banner">{error}</div>}

        {activePage !== "climate" && activePage !== "dashboard" && activePage !== "avisos" && activePage !== "occurrenceMap" && activePage !== "cameras" && (
          <section className="stats-row">
            <Stat icon={MessageSquareText} label="em triagem" value={triageIncidents.length} tone="amber" />
            <Stat icon={Siren} label="criticos" value={criticalCount} tone="red" />
            <Stat icon={Clock3} label="em campo" value={openIncidents.filter((incident) => incident.status === "in_progress").length} tone="blue" />
            <Stat icon={CheckCircle2} label="resolvidos" value={openIncidents.filter((incident) => incident.status === "resolved").length} tone="green" />
          </section>
        )}

        {activePage === "dashboard" ? (
          <GeneralDashboard
            incidents={incidents}
            onOpenKanban={() => setActivePage("kanban")}
            onOpenOccurrenceMap={() => setActivePage("occurrenceMap")}
          />
        ) : activePage === "triage" ? (
          <div className="workspace">
            <IncidentList incidents={triageIncidents} activeId={activeId} onSelect={setActiveId} />
            <ChatTriage
              incident={activeIncident?.status === "triage" ? activeIncident : null}
              messages={messages}
              onSend={handleSend}
              onConfirm={handleConfirmEmergency}
              onCloseAsNotEmergency={handleCloseAsNotEmergency}
              onUpdateDraft={setDraft}
              draft={draft}
            />
          </div>
        ) : activePage === "kanban" ? (
          <Kanban incidents={openIncidents} onMove={handleMove} />
        ) : activePage === "occurrenceMap" ? (
          <ClimateOccurrenceMapPanel />
        ) : activePage === "cameras" ? (
          <CamerasBCPanel />
        ) : activePage === "avisos" ? (
          <NoticesPanel />
        ) : activePage === "usuarios" ? (
          currentUser?.role === "admin" ? (
            <UsersPanel currentUserId={currentUser.id} />
          ) : (
            <p className="muted-text">Apenas administradores podem gerenciar usuarios.</p>
          )
        ) : (
          <WeatherAnalysisPanel />
        )}
      </section>
    </main>
  );
}

function StandaloneRiskMap({ username, onSessionExpired }) {
  async function handleLogout() {
    await request("/api/auth/logout", { method: "POST" }).catch(() => {});
    onSessionExpired();
  }

  return (
    <main className="standalone-map-shell">
      <header className="standalone-map-header">
        <div>
          <span className="eyebrow">Georreferenciamento</span>
          <h1>Mapa de areas de risco</h1>
        </div>
        <button className="logout-button" onClick={handleLogout} title="Sair">
          <LogOut size={16} />
          <span>{username}</span>
        </button>
      </header>
      <ClimateOccurrenceMapPanel standalone />
    </main>
  );
}

function App() {
  const [authStatus, setAuthStatus] = useState("checking");
  const [currentUser, setCurrentUser] = useState(null);
  const username = currentUser?.username ?? null;
  const pathname = window.location.pathname;
  const isCitizenOccurrenceRoute = ["/ocorrencia", "/area-risco"].some((route) => pathname.endsWith(route));
  const isStandaloneRiskMapRoute = pathname.endsWith("/mapa-risco");

  useEffect(() => {
    if (isCitizenOccurrenceRoute) {
      return;
    }
    request("/api/auth/me")
      .then((data) => {
        setCurrentUser(data);
        setAuthStatus("authenticated");
      })
      .catch(() => setAuthStatus("anonymous"));
  }, [isCitizenOccurrenceRoute]);

  function handleLoginSuccess(user) {
    setCurrentUser(user);
    setAuthStatus("authenticated");
  }

  function handleSessionExpired() {
    setCurrentUser(null);
    setAuthStatus("anonymous");
  }

  if (isCitizenOccurrenceRoute) {
    return <CitizenOccurrenceForm />;
  }

  if (authStatus === "checking") {
    return (
      <div className="auth-loading">
        <ShieldAlert size={32} />
      </div>
    );
  }

  if (authStatus === "anonymous") {
    return <Login onSuccess={handleLoginSuccess} />;
  }

  if (isStandaloneRiskMapRoute) {
    return <StandaloneRiskMap username={username} onSessionExpired={handleSessionExpired} />;
  }

  return <Dashboard currentUser={currentUser} username={username} onSessionExpired={handleSessionExpired} />;
}

createRoot(document.getElementById("root")).render(<App />);
