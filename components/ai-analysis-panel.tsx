"use client";

import { useEffect, useState } from "react";
import { AlertCircle, ExternalLink, LoaderCircle, Sparkles } from "lucide-react";
import type { AiAnalysis, AiGroundedStatement } from "@/types";

export interface AiAnalysisOption {
  scanId: string;
  label: string;
}

interface AnalysisStatusResponse {
  analysis: AiAnalysis | null;
  available: boolean;
  hasEvidence: boolean;
  message?: string;
}

interface AiAnalysisPanelProps {
  scanId?: string;
  options?: AiAnalysisOption[];
}

interface AiPanelState extends AnalysisStatusResponse {
  scanId: string;
  message: string;
  error: string;
}

function GroundedStatements({
  items,
  analysis,
}: {
  items: AiGroundedStatement[];
  analysis: AiAnalysis;
}) {
  return items.length === 0 ? <p className="ai-analysis-empty">Нэмэлт тайлбар бүртгэгдээгүй.</p> : (
    <ul className="ai-analysis-list">
      {items.map((item, index) => (
        <li key={`${item.text}-${index}`}>
          <p>{item.text}</p>
          <div className="ai-citations">
            {item.evidenceIds.map((id) => {
              const source = analysis.evidenceSources.find((entry) => entry.id === id);
              return source
                ? <a href={source.url} target="_blank" rel="noreferrer" key={id}>Нотолгоо {id.slice(0, 8)} <ExternalLink size={12} /></a>
                : <span key={id}>Нотолгоо {id.slice(0, 8)}</span>;
            })}
          </div>
        </li>
      ))}
    </ul>
  );
}

function TextList({ items }: { items: string[] }) {
  return items.length === 0
    ? <p className="ai-analysis-empty">Тусгай зөвлөмж бүртгэгдээгүй.</p>
    : <ul className="ai-analysis-list">{items.map((item, index) => <li key={`${item}-${index}`}><p>{item}</p></li>)}</ul>;
}

export function AiAnalysisPanel({ scanId, options = [] }: AiAnalysisPanelProps) {
  const [selectedScanId, setSelectedScanId] = useState(scanId ?? options[0]?.scanId ?? "");
  const activeScanId = scanId ?? (options.some((option) => option.scanId === selectedScanId)
    ? selectedScanId
    : options[0]?.scanId ?? "");
  const [panelState, setPanelState] = useState<AiPanelState>({
    scanId: "",
    analysis: null,
    available: false,
    hasEvidence: false,
    message: "",
    error: "",
  });
  const [isLoading, setIsLoading] = useState(false);
  const currentState: AiPanelState = panelState.scanId === activeScanId
    ? panelState
    : { scanId: activeScanId, analysis: null, available: false, hasEvidence: false, message: "", error: "" };

  useEffect(() => {
    if (!activeScanId) return;
    let active = true;
    void fetch(`/api/analysis?scanId=${encodeURIComponent(activeScanId)}`, { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json() as AnalysisStatusResponse & { error?: string };
        if (!response.ok) throw new Error(data.error ?? "AI тайлбарын төлөвийг уншиж чадсангүй.");
        if (active) {
          setPanelState({
            scanId: activeScanId,
            analysis: data.analysis,
            available: data.available,
            hasEvidence: data.hasEvidence,
            message: data.message ?? "",
            error: "",
          });
        }
      })
      .catch((cause: unknown) => {
        console.error("AI тайлбарын төлөвийг уншиж чадсангүй.", cause);
        if (active) {
          setPanelState({
            scanId: activeScanId,
            analysis: null,
            available: false,
            hasEvidence: false,
            message: "",
            error: cause instanceof Error ? cause.message : "AI тайлбарын төлөвийг уншиж чадсангүй.",
          });
        }
      });
    return () => { active = false; };
  }, [activeScanId]);

  async function requestAnalysis() {
    if (!activeScanId || isLoading || !currentState.available || !currentState.hasEvidence) return;
    setIsLoading(true);
    setPanelState((current) => ({ ...current, error: "", message: "" }));
    try {
      const response = await fetch("/api/analysis", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ scanId: activeScanId }),
      });
      const data = await response.json() as {
        status?: string;
        analysis?: AiAnalysis;
        message?: string;
        error?: string;
      };
      if (!response.ok) throw new Error(data.error ?? "AI тайлбар үүсгэж чадсангүй.");
      if (data.status === "no_evidence") {
        setPanelState((current) => ({
          ...current,
          hasEvidence: false,
          message: data.message ?? "AI тайлбарлах нотолгоо бүртгэгдээгүй.",
        }));
        return;
      }
      if (!data.analysis) throw new Error("AI тайлбарын хариу буруу бүтэцтэй байна.");
      setPanelState((current) => ({ ...current, analysis: data.analysis ?? null, message: "" }));
    } catch (cause) {
      console.error("AI тайлбар хүсэлт амжилтгүй.", cause);
      setPanelState((current) => ({
        ...current,
        error: cause instanceof Error ? cause.message : "AI тайлбар хүсэлт амжилтгүй.",
      }));
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <section className="panel ai-analysis-panel">
      <div className="panel-heading">
        <div><h2><Sparkles size={17} /> AI тайлбар ба эрсдэлийн үнэлгээ</h2><p>Бүртгэгдсэн скан, эх сурвалж, нотолгоог тайлбарлана; сканерын үр дүнг өөрчлөхгүй.</p></div>
      </div>
      {!scanId && options.length > 0 && <label className="scan-organization-select">Скан сонгох
        <select value={activeScanId} onChange={(event) => setSelectedScanId(event.target.value)}>
          {options.map((option) => <option value={option.scanId} key={option.scanId}>{option.label}</option>)}
        </select>
      </label>}
      {!activeScanId ? <p className="ai-analysis-fallback">Тайлбарлах скан алга байна.</p> : (
        <>
          <button className={`button ${currentState.available && currentState.hasEvidence && !currentState.analysis ? "button-primary" : "button-disabled"}`} type="button" onClick={requestAnalysis} disabled={!currentState.available || !currentState.hasEvidence || Boolean(currentState.analysis) || isLoading}>
            {isLoading ? <LoaderCircle className="spin" size={16} /> : <Sparkles size={16} />}
            {isLoading ? "AI тайлбар боловсруулж байна..." : currentState.analysis ? "AI тайлбар хадгалагдсан" : "AI тайлбар үүсгэх"}
          </button>
          {currentState.message && <p className="ai-analysis-fallback" role="status">{currentState.message}</p>}
          {currentState.error && <p className="error-message" role="alert"><AlertCircle size={15} />{currentState.error}</p>}
          {!currentState.analysis && currentState.available && currentState.hasEvidence && <p className="ai-analysis-note">AI-ийн хариуг нотолгооны ID-тай тулган шалгасны дараа хадгална.</p>}
          {currentState.analysis && (
            <div className="ai-analysis-content">
              <div className="ai-analysis-summary"><strong>Товч хураангуй</strong><p>{currentState.analysis.summary.text}</p><div className="ai-citations">{currentState.analysis.summary.evidenceIds.map((id) => {
                const source = currentState.analysis?.evidenceSources.find((entry) => entry.id === id);
                return source
                  ? <a href={source.url} target="_blank" rel="noreferrer" key={id}>Нотолгоо {id.slice(0, 8)} <ExternalLink size={12} /></a>
                  : <span key={id}>Нотолгоо {id.slice(0, 8)}</span>;
              })}</div></div>
              <div className="ai-analysis-columns">
                <section><h3>Ажиглагдсан баримт</h3><GroundedStatements items={currentState.analysis.observedFacts} analysis={currentState.analysis} /></section>
                <section><h3>AI тайлбар</h3><GroundedStatements items={currentState.analysis.interpretations} analysis={currentState.analysis} /></section>
                <section><h3>Боломжит засаглал, хариуцлагын эрсдэл</h3><GroundedStatements items={currentState.analysis.potentialRisks} analysis={currentState.analysis} /></section>
                <section><h3>Нэмж баталгаажуулах зүйл</h3><TextList items={currentState.analysis.verificationNeeded} /></section>
                <section><h3>Зөвлөмжит дараагийн алхам</h3><TextList items={currentState.analysis.followUpActions} /></section>
              </div>
              <p className="ai-legal-limitation"><strong>Хуулийн хязгаарлалт:</strong> {currentState.analysis.legalLimitation}</p>
              <small>Үүсгэсэн: {new Date(currentState.analysis.generatedAt).toLocaleString("mn-MN")} · {currentState.analysis.provider}</small>
            </div>
          )}
        </>
      )}
    </section>
  );
}
