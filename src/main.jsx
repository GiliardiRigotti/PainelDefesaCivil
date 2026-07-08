import React, { useEffect, useRef, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  CheckCircle2,
  Clock3,
  CloudRain,
  Columns3,
  Eye,
  EyeOff,
  Headset,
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
  Trash2
} from "lucide-react";
import { io } from "socket.io-client";
import "./styles.css";

const socket = io({ autoConnect: false, withCredentials: true });

const statusLabels = {
  triage: "Triagem",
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

const assignedTeamOptions = [
  "Defesa Civil",
  "Guarda Municipal",
  "Bombeiros",
  "Policia Militar"
];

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
    eyebrow: "Defesa Civil - El Nino",
    title: "Triagem de chamados"
  },
  kanban: {
    eyebrow: "Operacao de campo",
    title: "Kanban de emergencias"
  },
  climate: {
    eyebrow: "Risco hidrometeorologico",
    title: "Monitoramento climatico"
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

  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit"
  }).format(new Date(`${value}T12:00:00`));
}

async function request(path, options) {
  const response = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    ...options
  });

  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const error = new Error(body?.error || "Falha ao comunicar com a API.");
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

function SideMenu({ activePage, onNavigate, triageCount, openCount, username, onLogout }) {
  return (
    <aside className="side-menu">
      <div>
        <div className="brand-block">
          <ShieldAlert size={28} />
          <div>
            <strong>Defesa Civil</strong>
            <span>Painel BC Digital</span>
          </div>
        </div>

        <nav className="side-nav" aria-label="Menu principal">
          <button
            className={activePage === "dashboard" ? "active" : ""}
            onClick={() => onNavigate("dashboard")}
          >
            <LayoutDashboard size={20} />
            <span>Painel geral</span>
            <em>{triageCount + openCount}</em>
          </button>
          <button
            className={activePage === "triage" ? "active" : ""}
            onClick={() => onNavigate("triage")}
          >
            <Headset size={20} />
            <span>Triagem</span>
            <em>{triageCount}</em>
          </button>
          <button
            className={activePage === "kanban" ? "active" : ""}
            onClick={() => onNavigate("kanban")}
          >
            <Columns3 size={20} />
            <span>Kanban</span>
            <em>{openCount}</em>
          </button>
          <button
            className={activePage === "climate" ? "active" : ""}
            onClick={() => onNavigate("climate")}
          >
            <CloudRain size={20} />
            <span>Clima</span>
            <em>6</em>
          </button>
          <button
            className={activePage === "avisos" ? "active" : ""}
            onClick={() => onNavigate("avisos")}
          >
            <Megaphone size={20} />
            <span>Avisos</span>
          </button>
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

function GeneralDashboard({ incidents }) {
  const [weather, setWeather] = useState(null);
  const [loadingWeather, setLoadingWeather] = useState(true);

  async function loadWeather() {
    setLoadingWeather(true);

    try {
      const data = await request("/api/weather/balneario-camboriu");
      setWeather(data);
    } catch (error) {
      setWeather(null);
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
  const triageTotal = incidents.filter((incident) => incident.status === "triage").length;
  const openTotal = incidents.filter((incident) => ["open", "dispatched", "in_progress"].includes(incident.status)).length;
  const resolvedTotal = incidents.filter((incident) => incident.status === "resolved").length;
  const criticalTotal = incidents.filter((incident) => incident.priority === "critica").length;
  const highTotal = incidents.filter((incident) => incident.priority === "alta").length;
  const latestIncidents = incidents.slice(0, 5);
  const maxStatusCount = Math.max(...statusTotals.map((item) => item.count), triageTotal, 1);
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
        <article className="dashboard-card">
          <MessageSquareText size={22} />
          <span>Chamados em triagem</span>
          <strong>{triageTotal}</strong>
          <p>Entrada direta do botao de panico</p>
        </article>
        <article className="dashboard-card">
          <Siren size={22} />
          <span>Emergencias ativas</span>
          <strong>{openTotal}</strong>
          <p>{criticalTotal} criticas / {highTotal} alta prioridade</p>
        </article>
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
            <span>Triagem ao campo</span>
          </header>
          <div className="flow-bars">
            <div>
              <span>Triagem</span>
              <strong>{triageTotal}</strong>
              <i style={{ width: `${(triageTotal / maxStatusCount) * 100}%` }} />
            </div>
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
  const [riskLevel, setRiskLevel] = useState(incident?.priority || "alta");
  const [assignedTeams, setAssignedTeams] = useState(parseAssignedTeams(incident?.assignedTeam || "Defesa Civil"));
  const [description, setDescription] = useState("");
  const fileInputRef = useRef(null);

  useEffect(() => {
    setShowConfirmForm(false);
    setRiskLevel(incident?.priority || "alta");
    setAssignedTeams(parseAssignedTeams(incident?.assignedTeam || "Defesa Civil"));
    setDescription("");
  }, [incident?.id, incident?.priority, incident?.assignedTeam]);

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
    onConfirm({ priority: riskLevel, assignedTeam: assignedTeams.join(", "), description: trimmedDescription });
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
        <h2>Nenhum acionamento em triagem</h2>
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
          placeholder="Digite a pergunta de triagem..."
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
              placeholder="Descreva a situacao confirmada para aparecer no Kanban..."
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

function Kanban({ incidents, onMove }) {
  const [detailIncident, setDetailIncident] = useState(null);
  const [detailMessages, setDetailMessages] = useState([]);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const detailPhotos = detailMessages.filter((message) => message.imageUrl);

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
              <p>{detailIncident.notes || "Sem descricao registrada."}</p>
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

            <section className="incident-detail-section">
              <h3>Fotos da conversa</h3>
              {loadingDetails ? (
                <p className="muted-text">Carregando fotos...</p>
              ) : detailPhotos.length ? (
                <div className="detail-photo-grid">
                  {detailPhotos.map((message) => (
                    <a href={message.imageUrl} target="_blank" rel="noopener noreferrer" key={message.id}>
                      <img src={message.imageUrl} alt="Foto do atendimento" />
                    </a>
                  ))}
                </div>
              ) : (
                <p className="muted-text">Nenhuma foto enviada na conversa.</p>
              )}
            </section>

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
          </section>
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
              <article className={`inmet-alert ${alert.level}`} key={`${alert.id}-${alert.scope}`}>
                <div>
                  <span>{alert.scope}</span>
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
            {weather.sources?.cptecForecast?.forecasts?.length ? (
              <div className="forecast-list">
                {weather.sources.cptecForecast.forecasts.slice(0, 4).map((forecast) => (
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

function Dashboard({ username, onSessionExpired }) {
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

  async function handleConfirmEmergency({ priority, assignedTeam, description }) {
    if (!activeIncident) {
      return;
    }

    await request(`/api/incidents/${activeIncident.id}`, {
      method: "PATCH",
      body: JSON.stringify({
        status: "open",
        priority,
        emergencyType: activeIncident.emergencyType === "Aguardando triagem" ? "Emergencia climatica" : activeIncident.emergencyType,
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
      <SideMenu
        activePage={activePage}
        onNavigate={setActivePage}
        triageCount={triageIncidents.length}
        openCount={openIncidents.length}
        username={username}
        onLogout={handleLogout}
      />

      <section className="page-shell">
        <header className={`topbar ${activePage === "kanban" ? "topbar-compact" : ""}`}>
          {activePage !== "kanban" && (
            <div>
              <span className="eyebrow">{pages[activePage].eyebrow}</span>
              <h1>{pages[activePage].title}</h1>
            </div>
          )}
        </header>

        {error && <div className="error-banner">{error}</div>}

        {activePage !== "climate" && activePage !== "dashboard" && activePage !== "avisos" && (
          <section className="stats-row">
            <Stat icon={MessageSquareText} label="em triagem" value={triageIncidents.length} tone="amber" />
            <Stat icon={Siren} label="criticos" value={criticalCount} tone="red" />
            <Stat icon={Clock3} label="em campo" value={openIncidents.filter((incident) => incident.status === "in_progress").length} tone="blue" />
            <Stat icon={CheckCircle2} label="resolvidos" value={openIncidents.filter((incident) => incident.status === "resolved").length} tone="green" />
          </section>
        )}

        {activePage === "dashboard" ? (
          <GeneralDashboard incidents={incidents} />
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
        ) : activePage === "avisos" ? (
          <NoticesPanel />
        ) : (
          <WeatherAnalysisPanel />
        )}
      </section>
    </main>
  );
}

function App() {
  const [authStatus, setAuthStatus] = useState("checking");
  const [username, setUsername] = useState(null);

  useEffect(() => {
    request("/api/auth/me")
      .then((data) => {
        setUsername(data.username);
        setAuthStatus("authenticated");
      })
      .catch(() => setAuthStatus("anonymous"));
  }, []);

  function handleLoginSuccess(name) {
    setUsername(name);
    setAuthStatus("authenticated");
  }

  function handleSessionExpired() {
    setUsername(null);
    setAuthStatus("anonymous");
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

  return <Dashboard username={username} onSessionExpired={handleSessionExpired} />;
}

createRoot(document.getElementById("root")).render(<App />);
