"use client";

import { DeleteProject } from "./delete-project";
import { GraphScreen } from "./graph-screen";
import React, { useEffect, useState, useMemo, useCallback, useRef } from "react";
import {
  ReactFlow,
  Background,
  Panel,
  Handle,
  MarkerType,
  useStore,
  getViewportForBounds,
  getNodesBounds,
  Position,
  useReactFlow,
  useOnViewportChange,
  type Node,
  type Edge,
  type NodeProps,
  type Viewport,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import "./graph-theme.css";
import "./impact.css";
import { Workspace, views, Metric, Icon, type View } from "./workspace";
import { Changes } from "./changes";
import { Welcome, type Analysis } from "./welcome";
import { Architecture } from "./architecture";
import dagre from "@dagrejs/dagre";
import {
  traceDependents, dependencyPath, BRANCH_PAGE_SIZE, branchKey, buildDependencyIndex, visibleNeighborhood,
  type BranchLimits, type Direction,
} from "@/lib/dependency-explorer";

const API_BASE = `${(process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080").replace(/\/+$/, "")}/api/projects`;
const BACKEND = API_BASE.slice(0, -"/api/projects".length);

async function connectionFailure() {
  try {
    const response = await fetch(BACKEND + "/api/health", {
      cache: "no-store", signal: AbortSignal.timeout(8000),
    });
    const status = await response.json();
    if (response.status === 503 && status.message === "DATABASE_UNAVAILABLE")
      return "The backend cannot connect to its database. Check PostgreSQL and retry.";
    if (response.ok && status.success) return "";
  } catch { /* Health could not be verified. */ }
  return "Backend unavailable at " + BACKEND + ". Check the startup terminal and retry.";
}

type ProjectOption = { id: number; projectName: string; projectPath?: string; language?: string; status?: string };

function sourceLabel(file: string, projectPath?: string) {
  const normalized = (file || "").replaceAll("\\", "/");
  const root = projectPath?.replaceAll("\\", "/").replace(/\/+$/, "");
  if (root && normalized.startsWith(root + "/")) return normalized.slice(root.length + 1);
  return /^(?:[A-Za-z]:|\/)/.test(normalized) ? normalized.split("/").pop() || normalized : normalized;
}
// ==========================================
// TYPES & DATA MODELS
// ==========================================

type GraphNode = {
  id: string;
  label: string;
  filePath: string;
};

type GraphData = {
  nodes: GraphNode[];
  edges: { source: string; target: string }[];
};

type GraphNodeData = {
  label: string;
  filePath: string;
  isSelected?: boolean;
  isImpacted?: boolean;
  root?: boolean;
  distance?: number;
  branches?: { direction: Direction; total: number; shown: number }[];
  toggleBranch?: (direction: Direction, more?: boolean) => void;
  [key: string]: unknown;
};

type ImpactGraphNode = Node<GraphNodeData>;

// ==========================================
// DAGRE AUTOMATIC LAYOUT HELPER
// ==========================================

function layoutGraph(
  graphNodes: ImpactGraphNode[],
  graphEdges: Edge[]
): ImpactGraphNode[] {
  const graph = new dagre.graphlib.Graph();

  graph.setDefaultEdgeLabel(() => ({}));
  graph.setGraph({
    rankdir: "LR",
    nodesep: 24,
    ranksep: 40,
    marginx: 30,
    marginy: 30,
  });

  graphNodes.forEach((node) => {
    graph.setNode(node.id, { width: 216, height: 90 });
  });

  graphEdges.forEach((edge) => {
    graph.setEdge(edge.source, edge.target);
  });

  dagre.layout(graph);

  return graphNodes.map((node) => {
    const position = graph.node(node.id);

    return {
      ...node,
      position: {
        x: position.x - 108,
        y: position.y - 45,
      },
    };
  });
}

type Summary = { totalClasses: number; totalDependencies: number };
const initialSummary: Summary = { totalClasses: 0, totalDependencies: 0 };

function normalizeImpacted(data: unknown): string[] {
  let items: unknown[] = [];

  if (Array.isArray(data)) {
    items = data;
  } else if (typeof data === "object" && data !== null) {
    const record = data as Record<string, unknown>;
    const candidate =
      record.impactedClasses ?? record.impacted ?? record.affectedClasses;

    if (Array.isArray(candidate)) {
      items = candidate;
    }
  }

  return items
    .map((item) => {
      if (typeof item === "string") return item;

      if (typeof item === "object" && item !== null) {
        const record = item as Record<string, unknown>;
        const name = record.className ?? record.id;
        return typeof name === "string" ? name : null;
      }

      return null;
    })
    .filter((item): item is string => item !== null);
}

// ==========================================
// CUSTOM REACT FLOW NODE COMPONENT
// ==========================================

const CustomNetworkNode = ({ id, data }: NodeProps<ImpactGraphNode>) => (
  <div className={`graph-card w-[216px] rounded-lg border px-3 py-2 ${data.root ? "root" : ""} ${data.isSelected ? "target" : data.isImpacted ? "affected" : ""} ${(data.distance ?? 0) > 1 ? "indirect" : ""}`}>
    <Handle type="target" position={Position.Left} />
    <div className="flex items-center justify-between gap-2 text-[11px] graph-meta">
      <span>{data.root ? "Focus class" : "Class"}</span>
      {data.isSelected ? <span className="graph-role-origin">Impact target</span> : data.isImpacted ? <span className={`graph-role-impact ${data.distance !== undefined && data.distance > 1 ? "graph-role-indirect" : ""}`}>{data.distance === 1 ? "Direct" : data.distance ? "Indirect" : "Affected"}</span> : null}
    </div>
    <p title={[id, data.filePath].filter(Boolean).join(" · ")} className="truncate text-sm font-semibold graph-label">{data.label}</p>
    <div className="nodrag nopan mt-2 flex flex-wrap gap-1">
      {data.branches?.map(({ direction, total, shown }) => {
        const label = direction === "dependencies" ? "Uses" : "Used by";
        return <React.Fragment key={direction}>
          <button type="button" aria-label={`${shown ? "Collapse" : "Expand"} ${direction} of ${id}`}
            aria-expanded={shown > 0} disabled={!total}
            className="graph-branch rounded border px-1.5 py-1 text-[11px] disabled:opacity-40"
            onClick={(event) => { event.stopPropagation(); data.toggleBranch?.(direction); }}>
            {shown ? "−" : "+"} {label} {total}
          </button>
          {shown > 0 && shown < total && <button type="button" aria-label={`More ${direction} of ${id}`}
            className="text-xs graph-more" onClick={(event) => { event.stopPropagation(); data.toggleBranch?.(direction, true); }}>More</button>}
        </React.Fragment>;
      })}
    </div>
    <Handle type="source" position={Position.Right} />
  </div>
);

type CameraMemory = { key: string; viewport: Viewport } | null;
function FrameNeighborhood({ layout, scope, memoryRef, focusId }: {
  focusId: string | null | undefined;
  layout: ImpactGraphNode[]; scope: string; memoryRef: React.RefObject<CameraMemory>;
}) {
  const width = useStore(state => state.width);
  const height = useStore(state => state.height);
  const { setViewport, setCenter, zoomIn, zoomOut, fitView } = useReactFlow();
  const zoom = useStore(state => state.transform[2]);
  const focus = layout.find(n => n.id === focusId) ?? layout[0];
  const focusPoint = useRef({x:0,y:0});
  useEffect(() => {
    if (focus) focusPoint.current = {x:focus.position.x+108, y:focus.position.y+45};
  }, [focus]);
  const ready = useStore(state => !!state.panZoom);
  const activeKey = useRef("");
  useOnViewportChange({ onEnd(viewport) {
    if (activeKey.current) memoryRef.current = { key: activeKey.current, viewport };
  } });
  const bounds = useMemo(() => getNodesBounds(layout.map(node => ({
    ...node, width: 216, height: 90,
  }))), [layout]);
  const { x, y, width: graphWidth, height: graphHeight } = bounds;
  useEffect(() => {
    if (!ready || !width || !height || !graphWidth || !graphHeight) return;
    const viewport = getViewportForBounds({ x, y, width: graphWidth, height: graphHeight }, width, height, 0.01, 1.15, 0.15);
    if (viewport.zoom < 0.8) {
      viewport.zoom = 0.95;
      viewport.x = width / 2 - focusPoint.current.x * viewport.zoom;
      viewport.y = height / 2 - focusPoint.current.y * viewport.zoom;
    }
    const key = JSON.stringify([scope, width, height, x, y, graphWidth, graphHeight]);
    activeKey.current = key;
    void setViewport(memoryRef.current?.key === key ? memoryRef.current.viewport : viewport);
    return () => { activeKey.current = ""; };
  }, [ready, graphHeight, graphWidth, height, memoryRef, scope, setViewport, width, x, y]);
  return <>
    <Panel position="bottom-left" className="ig-camera" aria-label="Graph controls">
      <button type="button" aria-label="Zoom out" onClick={()=>void zoomOut()}>−</button>
      <output>{Math.round(zoom*100)}%</output>
      <button type="button" aria-label="Zoom in" onClick={()=>void zoomIn()}>+</button>
      <button type="button" onClick={()=>void fitView({padding:0.12,minZoom:0.01,maxZoom:1.15})}>Fit all</button>
      <button type="button" onClick={()=>{if(focus)void setCenter(focus.position.x+108,focus.position.y+45,{zoom:1})}}>Read class</button>
    </Panel>
  </>;
}

// ==========================================
// MAIN DASHBOARD COMPONENT
// ==========================================

export default function Home() {
  const camera = useRef<CameraMemory>(null);
  const [nodes, setNodes] = useState<ImpactGraphNode[]>([]);
  const [edges, setEdges] = useState<Edge[]>([]);
  const [summary, setSummary] = useState<Summary>(initialSummary);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [scanning, setScanning] = useState(false);
  const [repoUrl, setRepoUrl] = useState("");
  const [repoScanning, setRepoScanning] = useState(false);
  const [repoError, setRepoError] = useState("");

  const [selectedClass, setSelectedClass] = useState("");
  const [serverTrace, setServerTrace] = useState<ReturnType<typeof traceDependents> | null>(null);
  const [impactedClasses, setImpactedClasses] = useState<string[]>([]);
  const [analyzing, setAnalyzing] = useState(false);
  const [impactError, setImpactError] = useState("");
  const [analysisComplete, setAnalysisComplete] = useState(false);
  const [nodeSearchQuery, setNodeSearchQuery] = useState("");
  const [focusRoot, setFocusRoot] = useState<string | null>(null);
  const [inspectedId, setInspectedId] = useState<string | null>(null);
  const [branchLimits, setBranchLimits] = useState<BranchLimits>(() => new Map());

  const nodeTypes = useMemo(() => ({ custom: CustomNetworkNode }), []);
  const [projects, setProjects] = useState<ProjectOption[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<number | null>(null);
  const [loadingProjects, setLoadingProjects] = useState(true);
  const [listError, setListError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const API = activeProjectId === null ? null : `${API_BASE}/${activeProjectId}`;

  useEffect(() => {
    const controller = new AbortController();
    async function loadProjects() {
      const timer = setTimeout(() => controller.abort("timeout"), 15000);
      try {
        const response = await fetch(API_BASE, { signal: controller.signal });
        if (!response.ok) throw new Error(`Could not load projects (${response.status}).`);
        const saved: ProjectOption[] = await response.json();
        if (controller.signal.aborted) return;
        const ordered = [...saved].sort((a, b) => b.id - a.id);
        setListError("");
        if (attempt === 0) setLoading(ordered.length > 0);
        setProjects(ordered);
        setActiveProjectId(current => ordered.some(p => p.id === current) ? current : ordered[0]?.id ?? null);
      } catch {
        if (controller.signal.aborted && controller.signal.reason !== "timeout") return;
        const reason = await connectionFailure();
        if (!disposed) {
          setListError(reason || "Repository retrieval failed. The backend is reachable but the list could not be loaded.");
          setLoading(false);
        }
      } finally {
        clearTimeout(timer);
        if (!disposed) setLoadingProjects(false);
      }
    }

    let disposed = false;
    void loadProjects();
    return () => { disposed = true; controller.abort(); };
  }, [attempt]);

  const applyHighlights = useCallback(
    (
      graphNodes: ImpactGraphNode[],
      selected: string,
      impacted: string[]
    ): ImpactGraphNode[] => {
      const impactedIds = new Set(impacted);
      return graphNodes.map((node) => {
        const isSelected = node.id === selected;
        const isImpacted = impactedIds.has(node.id);

        return {
          ...node,
          type: "custom",
          data: {
            ...node.data,
            isSelected,
            isImpacted,
          },
        };
      });
    },
    []
  );

  async function loadGraph(signal?: AbortSignal) {
    if (!API) return;
    try {
      const [graphResponse, summaryResponse] = await Promise.all([
        fetch(`${API}/graph`, { signal }),
        fetch(`${API}/summary`, { signal }),
      ]);

      if (!graphResponse.ok || !summaryResponse.ok) {
        throw new Error(
          "Could not load graph. Check that the backend is running."
        );
      }

      const graph: GraphData = await graphResponse.json();
      const stats = await summaryResponse.json();
      if (signal?.aborted) return;

      const newNodes: ImpactGraphNode[] = graph.nodes.map((item) => ({
        id: item.id,
        type: "custom",
        position: { x: 0, y: 0 },
        sourcePosition: Position.Right,
        targetPosition: Position.Left,
        data: {
          label: item.label,
          filePath: sourceLabel(item.filePath, projects.find(p => p.id === activeProjectId)?.projectPath),
        },
        style: {},
      }));

      const newEdges: Edge[] = graph.edges.map((item, index) => ({
        id: `${item.source}-${item.target}-${index}`,
        source: item.source,
        target: item.target,
        animated: false,
        markerEnd: { type: MarkerType.ArrowClosed, color: "#94a3b8" },
        style: {
          stroke: "#94a3b8",
          strokeWidth: 1.6,
        },
      }));

      setNodes(newNodes);
      setEdges(newEdges);
      setError("");

      setSummary({
        totalClasses: Number(stats.totalClasses ?? graph.nodes.length),
        totalDependencies: Number(
          stats.totalDependencies ?? graph.edges.length
        ),
      });
    } catch (err) {
      if (signal?.aborted) return;
      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong while loading the graph."
      );
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }

  async function rescan() {
    if (!API) return;
    setScanning(true);
    setError("");
    setImpactError("");
    setImpactedClasses([]);
    setAnalysisComplete(false);

    try {
      const response = await fetch(`${API}/graph`, { method: "POST" });

      if (!response.ok) {
        throw new Error("Project scan failed.");
      }

      setSelectedClass("");
      setFocusRoot(null);
      setInspectedId(null);
      setBranchLimits(new Map());
      await loadGraph();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Scan failed.");
    } finally {
      setScanning(false);
    }
  }

  async function analyzeImpact(target: string) {
    if (!target || !API) return;

    setAnalyzing(true);
    setImpactError("");
    setImpactedClasses([]);
    setAnalysisComplete(false);

    try {
      const query = "?className=" + encodeURIComponent(target);
      let response = await fetch(API + "/impact/details" + query);
      const legacy = response.status === 404;
      if (legacy) response = await fetch(API + "/impact" + query);

      if (!response.ok) {
        throw new Error(`Impact analysis failed (${response.status}).`);
      }

      const data: unknown = await response.json();
      const impacted = normalizeImpacted(data);

      if (legacy) {
        setServerTrace(null);
      } else {
        if (!Array.isArray(data)) throw new Error("Invalid impact details.");
        const hops = new Map([[target, 0]]);
        const towardTarget = new Map<string, string>();
        for (const { className, nextHop, distance, classification } of data) {
          if (hops.has(className) || !Number.isInteger(distance) || hops.get(nextHop) !== distance - 1 ||
              classification !== (distance === 1 ? "DIRECT" : "INDIRECT")) {
            throw new Error("Inconsistent impact paths. Rescan and try again.");
          }
          hops.set(className, distance);
          towardTarget.set(className, nextHop);
        }
        setServerTrace({ hops, towardTarget });
      }
      setImpactedClasses(impacted);
      setAnalysisComplete(true);
      if (project) setHistory(previous => [{project:project.projectName,target,count:impacted.length}, ...previous].slice(0,4));

    } catch (err) {
      setImpactError(
        err instanceof Error ? err.message : "Impact analysis failed."
      );
    } finally {
      setAnalyzing(false);
    }
  }

  
  async function importGitHubRepository() {
    const url = repoUrl.trim();

    if (loadingProjects || loading || scanning || analyzing || repoScanning) return;

    if (!url) {
      setRepoError("Enter a public GitHub repository URL.");
      return;
    }

    setRepoScanning(true);
    setRepoError("");
    setError("");
    setImpactError("");
    try {
      const response = await fetch(`${API_BASE}/github-import`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          repositoryUrl: url,
        }),
      });

      const result = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(
          result?.message ||
            result?.error ||
            `Repository import failed (${response.status}).`
        );
      }

      if (
        !result ||
        typeof result.projectId !== "number" ||
        typeof result.projectName !== "string"
      ) {
        throw new Error(
          "The backend did not return a valid project ID."
        );
      }

      setProjects((current) => [
        { id: result.projectId, projectName: result.projectName },
        ...current.filter((project) => project.id !== result.projectId),
      ]);
      changeProject(result.projectId);
      setRepoUrl("");
    } catch (err) {
      const reason = await connectionFailure();
      if (reason) setListError(reason);
      const detail = err instanceof TypeError ? "Check saved repositories before trying again." :
        err instanceof Error ? err.message : "Check the GitHub URL.";
      setRepoError("Repository import failed. " + detail);
    } finally {
      setRepoScanning(false);
    }
  }


  function changeProject(id: number | null) {
    if (id === activeProjectId) return;
    setSelectedClass("");
    setImpactedClasses([]);
    setAnalysisComplete(false);
    setImpactError("");
    setNodes([]);
    setEdges([]);
    setFocusRoot(null);
    setInspectedId(null);
    setBranchLimits(new Map());
    setNodeSearchQuery("");
    setSummary(initialSummary);
    setLoading(id !== null);
    setActiveProjectId(id);
  }

  function handleClassChange(value: string, refocus = true) {
    if (analyzing || scanning || repoScanning || loading) return;
    setSelectedClass(value);
    setInspectedId(value || null);
    if (refocus) {
      setFocusRoot(value || null);
      setBranchLimits(new Map());

    }
    setImpactedClasses([]);
    setImpactError("");
    setAnalysisComplete(false);

  }

  useEffect(() => {
    const controller = new AbortController();
    void Promise.resolve().then(() => {
      if (!controller.signal.aborted) return loadGraph(controller.signal);
    });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeProjectId]);

  const busy = loadingProjects || loading || scanning || analyzing || repoScanning;

  const nodeById = useMemo(() => new Map(nodes.map((node) => [node.id, node])), [nodes]);
  const index = useMemo(() => buildDependencyIndex(nodeById.keys(), edges), [nodeById, edges]);
  const rootId = focusRoot && nodeById.has(focusRoot) ? focusRoot : nodes[0]?.id ?? null;
  const neighborhood = useMemo(
    () => visibleNeighborhood(index, rootId, branchLimits),
    [index, rootId, branchLimits],
  );
  const positioned = useMemo(() => layoutGraph(
    neighborhood.nodeIds.flatMap((id) => {
      const node = nodeById.get(id);
      return node ? [node] : [];
    }),
    neighborhood.edges,
  ), [neighborhood, nodeById]);
  const trace = useMemo(() => analysisComplete && serverTrace ? serverTrace : traceDependents(index, selectedClass), [analysisComplete, serverTrace, index, selectedClass]);
  const visibleNodes = useMemo(
    () => applyHighlights(positioned, selectedClass, analysisComplete ? impactedClasses : []).map((node) => ({
      ...node, data: { ...node.data, root: node.id === rootId, distance: node.data.isImpacted ? trace.hops.get(node.id) : undefined,
        branches: (["dependencies", "dependents"] as const).map((direction) => ({
          direction, total: index[direction].get(node.id)?.length ?? 0,
          shown: branchLimits.get(branchKey(node.id, direction)) ?? 0,
        })),
        toggleBranch: (direction: Direction, more = false) => setBranch(node.id, direction, more),
      },
    })),
    [analysisComplete, applyHighlights, branchLimits, impactedClasses, index, positioned, rootId, selectedClass, trace],
  );

  const visibleIds = useMemo(() => new Set(neighborhood.nodeIds), [neighborhood]);
  const inspector = inspectedId && visibleIds.has(inspectedId) ? inspectedId : rootId;

  function setBranch(id: string, direction: Direction, more: boolean) {
    const key = branchKey(id, direction);
    setBranchLimits((current) => {
      const next = new Map(current);
      const shown = current.get(key) ?? 0;
      if (!more && shown > 0) next.delete(key);
      else next.set(key, shown + BRANCH_PAGE_SIZE);
      return next;
    });
  }

  const filteredNodes = useMemo(() => {
    const search = nodeSearchQuery.trim().toLowerCase();
    return nodes.filter((node) =>
      node.id.toLowerCase().includes(search) ||
      node.data.label.toLowerCase().includes(search)
    );
  }, [nodes, nodeSearchQuery]);
  const searchOptions = useMemo(() => {
    const options = filteredNodes.slice(0, 100);
    const selected = nodeById.get(selectedClass);
    if (selected && !options.some((node) => node.id === selectedClass)) options.unshift(selected);
    return options;
  }, [filteredNodes, nodeById, selectedClass]);

  const [view, setView] = useState<View>("dashboard");
  const [history, setHistory] = useState<Analysis[]>([]);
  const [compact, setCompact] = useState(false);
  const [removedNotice, setRemovedNotice] = useState("");
  const [repoFilter, setRepoFilter] = useState("");
  const [resultLimit, setResultLimit] = useState(25);
  const [impactFilter, setImpactFilter] = useState("all");
  const [pathId, setPathId] = useState("");
  const project = projects.find(p => p.id === activeProjectId);
  const details = inspector ? nodeById.get(inspector) : undefined;
  const directory = useMemo(() => [...nodeById.keys()].sort((a, b) =>
    (index.dependents.get(b)?.length ?? 0) - (index.dependents.get(a)?.length ?? 0) || a.localeCompare(b)), [index, nodeById]);
  const matches = useMemo(() => directory.filter(id => id.toLowerCase().includes(nodeSearchQuery.trim().toLowerCase())), [directory, nodeSearchQuery]);

  const direct = impactedClasses.filter(id => trace.hops.get(id) === 1).length;
  const indirect = impactedClasses.filter(id => (trace.hops.get(id) ?? 0) > 1).length;
  const visibleProjects = projects.filter(p => p.projectName.toLowerCase().includes(repoFilter.toLowerCase()));
  function focus(id: string) {
    handleClassChange(id);
    setNodeSearchQuery("");
    setView("explorer");
  }
  function analyze(id: string) {
    if (busy || !id) return;
    setSelectedClass(id);
    setResultLimit(25);
    setImpactFilter("all");
    setPathId("");
    setView("impact");
    void analyzeImpact(id);
  }
  const search = <label className="search"><Icon name="search" /><input aria-label="Search classes" placeholder="Find a class or package" value={nodeSearchQuery} onChange={e => setNodeSearchQuery(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && matches.length) {
      if (view === "impact") handleClassChange(matches[0], false);
      else focus(matches[0]);
    } }} /></label>;
  const searchResults = nodeSearchQuery.trim() && <div className="matches">{matches.length ? matches.slice(0, 20).map(id => <button key={id} disabled={busy} onClick={() => focus(id)}>{id}</button>) : <p>No matching classes.</p>}</div>;
  const activity = loadingProjects ? "Loading repositories…" : repoScanning ? "Importing and scanning Java source…" : scanning ? "Rebuilding the dependency graph…" : loading ? "Loading architecture…" : analyzing ? "Tracing affected classes…" : "";
  const connection = listError ? <div className="notice error" role="alert">
    {listError} {projects.length > 0 && "Showing previously loaded repositories."}
    <button disabled={busy} onClick={() => {
      setLoadingProjects(true);
      setRepoError("");
      setAttempt(n => n + 1);
    }}>Retry connection</button>
  </div> : null;
  if (view === "changes") return <Workspace view={view} navigate={setView} collapsed={compact} toggle={()=>setCompact(!compact)} project={project?.projectName || "Workspace"}>
    <div className="surface">
      <div className="page-heading"><div><h1>Change Intelligence</h1><p>Compare committed source and trace potential consequences across both revisions.</p></div></div>
      {connection}
      <label className="block my-4">Repository
        <select className="w-full" aria-label="Comparison repository" value={activeProjectId ?? ""} disabled={busy} onChange={e=>changeProject(Number(e.target.value))}>
          {projects.map(p=><option key={p.id} value={p.id}>{p.projectName}</option>)}
        </select>
      </label>
      {API ? <Changes key={API} api={API+"/changes"}/> : !listError && !loadingProjects && <button className="primary" onClick={()=>setView("repositories")}>Import a repository</button>}
    </div>
  </Workspace>;
  if (view === "dashboard" || view === "guide" || view === "about" || view === "docs") {
    return <Workspace view={view} navigate={setView} collapsed={compact} toggle={() => setCompact(!compact)}
      project={view === "docs" ? "Resources" : "General"}>
      <div className="surface" key={view}>
        {view === "dashboard" && connection}
        <Welcome view={view} navigate={setView} projects={projects} current={project} summary={summary}
          history={history} ready={!listError && !loading && !loadingProjects && !error} busy={busy}
          open={(id, destination) => {changeProject(id); setView(destination);}} />
        {error && view === "dashboard" && <p className="notice error" role="alert">{error} <button onClick={() => window.location.reload()}>Retry</button></p>}
      </div>
    </Workspace>;
  }
  const title = views[view];
  const descriptions = { repositories: "Import a public GitHub repository or open a saved analysis.", overview: "Explore the structure of your Java codebase and the classes other components rely on.", explorer: "Follow dependencies and trace the classes that use them.", impact: "Review which classes depend on a proposed change, and how the change reaches them." };
  return <Workspace view={view} navigate={setView} collapsed={compact} toggle={() => setCompact(!compact)} project={project?.projectName || "Workspace"}>
    <div className="surface">
      <div className="page-heading"><div><h1>{title}</h1><p>{descriptions[view]}</p></div>
        {view !== "repositories" && project && <button className="secondary" disabled={busy} onClick={rescan}>Rescan project</button>}
      </div>
      {connection}
      {activity && <p className="notice" role="status">{activity}</p>}
      {error && <div className="notice error" role="alert">{error} <button disabled={busy} onClick={() => API ? void loadGraph() : window.location.reload()}>Retry</button></div>}
      {view === "repositories" ? <>
        <form className="panel import" onSubmit={e => { e.preventDefault(); void importGitHubRepository(); }}>
          <label htmlFor="repo-url">Import from GitHub</label><div className="form-row"><input id="repo-url" type="url" required placeholder="https://github.com/owner/repository" value={repoUrl} onChange={e => setRepoUrl(e.target.value)} /><button className="primary" disabled={busy || !!listError}>Import repository</button></div>
          {repoError && <p role="alert" className="error">{repoError}</p>}
        </form>
        <section className="panel"><div className="bar"><h2>Saved repositories{!loadingProjects && !listError && " (" + projects.length + ")"}</h2><span role="status">{loadingProjects ? "Connecting…" : listError ? "List unavailable" : "Repositories loaded"}</span><input aria-label="Filter repositories" placeholder="Filter repositories" value={repoFilter} onChange={e => setRepoFilter(e.target.value)} /></div>
          {removedNotice && <p className="ig-deleted" role="status">{removedNotice}</p>}
          {visibleProjects.map(p => <div className="ig-project-row" key={p.id}><button className="row" disabled={busy} onClick={() => { changeProject(p.id); setView("overview"); }}><Icon name="repositories" /><strong>{p.projectName}{p.language && <small className="repo-meta">{p.language}{p.status ? " · "+p.status.toLowerCase() : ""}</small>}</strong><span>{p.id === activeProjectId ? "Current project" : "Open project"}</span><Icon name="arrow" /></button>
            <DeleteProject project={p} current={p.id === activeProjectId} disabled={busy || !!listError} apiBase={API_BASE}
              onRemoved={() => {
                const remaining = projects.filter(item => item.id !== p.id);
                setProjects(remaining);
                if (p.id === activeProjectId) {
                  setError("");
                  changeProject(remaining[0]?.id ?? null);
                }
                if (!remaining.length) setRepoFilter("");
                setRemovedNotice(p.projectName + " was removed from ImpactGraph.");
              }} />
          </div>)}
          {!visibleProjects.length && !listError && !loadingProjects && <p className="empty">{projects.length ? "No repositories match this filter." : "Import your first repository to start exploring."}</p>}
        </section>
        <p className="tagline">Understand dependencies. Anticipate impact. Engineer with confidence.</p>
      </> : !project ? !listError && !activity && !error && <div className="panel empty"><h2>Start with a repository</h2><p>Import Java source to build its dependency graph.</p><button className="primary" onClick={() => setView("repositories")}>Open repositories</button></div> :
        (loading || loadingProjects || (error && !nodes.length)) ? null : view === "overview" ? <>
          <section className="metrics"><Metric label="Java classes" value={summary.totalClasses} /><Metric label="Dependencies" value={summary.totalDependencies} /><Metric label="Classes with dependents" value={index.dependents.size} /></section>
          <div className="overview-grid"><section className="panel"><div className="bar"><h2>Class directory</h2><span>{matches.length.toLocaleString()} classes</span></div><div className="search-wrap">{search}</div>
            <div className="table-label"><span>Class</span><span>Used by</span></div>{matches.slice(0, 50).map(id => <button className="row" key={id} disabled={busy} onClick={() => focus(id)}><Icon name="source" /><strong>{id}</strong><span>{index.dependents.get(id)?.length ?? 0}</span><Icon name="arrow" /></button>)}
            {!matches.length && <p className="empty">No classes match this view.</p>}{matches.length > 50 && <p className="empty">Showing the first 50. Search to narrow the directory.</p>}
          </section><section className="panel insight"><Icon name="explorer" /><h2>Most depended on</h2>{directory.length && index.dependents.size ? <><h3>{nodeById.get(directory[0])?.data.label}</h3><p>{index.dependents.get(directory[0])?.length} {index.dependents.get(directory[0])?.length === 1 ? "class directly uses" : "classes directly use"} this class. Explore its incoming branches to review those relationships.</p><button className="secondary" onClick={() => focus(directory[0])}>Explore class <Icon name="arrow" /></button></> : <p>No incoming dependencies in the saved graph.</p>}</section></div>
        </> : view === "explorer" ? <>
          {API && <Architecture key={API} api={API} classes={index.nodes} edges={edges} focus={focus} />}
          <div className="explore-grid"><GraphScreen count={visibleNodes.length+" of "+nodes.length+" visible"}>
            <div className="tools"><div className="finder">{search}{searchResults}</div><button className="secondary" disabled={!branchLimits.size} onClick={() => {setBranchLimits(new Map());setInspectedId(rootId);}}>Collapse all branches</button></div>
            <div className="canvas">{nodes.length ? <ReactFlow key={activeProjectId + "-" + rootId} nodes={visibleNodes} edges={neighborhood.edges.map(edge => ({ ...edge, style: { ...edge.style, stroke: "var(--graph-neutral, #94a3b8)" }, markerEnd: { type: MarkerType.ArrowClosed, color: "#94a3b8" } }))} nodeTypes={nodeTypes} onNodeClick={(_, node) => {if (node.id !== selectedClass) handleClassChange(node.id, false);}} nodesConnectable={false} nodesDraggable={false} minZoom={0.01}>
              <Background color="var(--border)" gap={20} size={1} /><FrameNeighborhood focusId={inspector} layout={positioned} scope={JSON.stringify([activeProjectId,rootId])} memoryRef={camera} />
            </ReactFlow> : <p className="empty">No classes in this saved graph. Rescan to check the source.</p>}</div>
            <footer className="map-caption"><span className="line-key" /> Arrows point from a class to the class it uses. <span className="graph-legend"><span className="graph-role-origin">Focus / target</span><span className="graph-role-impact">Direct / affected</span><span className="graph-role-indirect">Indirect</span></span></footer>
          </GraphScreen><aside className="panel inspector"><div className="bar"><h2>Class inspector</h2></div>{details && inspector ? <div className="inset"><span className="kind"><Icon name="source" /> Java class</span><h3>{details.data.label}</h3><code>{inspector}</code><dl><dt>Source file</dt><dd>{details.data.filePath || "Unavailable"}</dd><dt>Dependencies</dt><dd>{index.dependencies.get(inspector)?.length ?? 0}</dd><dt>Dependents</dt><dd>{index.dependents.get(inspector)?.length ?? 0}</dd></dl>
            <button className="primary" disabled={busy} onClick={() => analyze(inspector)}>Analyze {details.data.label}</button>{inspector !== rootId && <button className="secondary" onClick={() => focus(inspector)}>Focus {details.data.label}</button>}</div> : <p className="empty">Choose a class to inspect.</p>}</aside></div>
        </> : <><section className="panel impact-input"><h2>Change target</h2><div className="form-row"><select aria-label="Impact target" disabled={busy} value={selectedClass} onChange={e => handleClassChange(e.target.value,false)}><option value="">Choose a class</option>{searchOptions.map(n => <option key={n.id} value={n.id}>{n.id}</option>)}</select><button className="primary" disabled={busy || !selectedClass} onClick={() => analyze(selectedClass)}>Analyze impact</button></div>{search}<p>Filter the target list by class or package. Up to 100 matches are shown.</p></section>
          {impactError && <p className="notice error" role="alert">{impactError}</p>}
          {analysisComplete && <div className="impact-results">
            <p className="impact-caveat">Static dependency analysis identifies potential consequences, not guaranteed runtime failures.</p>
            <section className="impact-metrics">{[{label:"Potentially affected",value:impactedClasses.length,role:"origin"},{label:"Direct dependents",value:direct,role:"direct"},{label:"Indirect dependents",value:indirect,role:"indirect"}].map(m=><div className={`impact-stat ${m.role}`} key={m.role}><span>{m.label}</span><strong>{m.value}</strong></div>)}</section>
            <section className="panel impact-list"><div className="bar"><h2>Impact paths</h2><button className="secondary" onClick={() => setView("explorer")}>View graph</button></div>
              <div className="impact-filters">{[{id:"all",label:`All (${impactedClasses.length})`},{id:"direct",label:`Direct (${direct})`},{id:"indirect",label:`Indirect (${indirect})`},...(impactedClasses.length>direct+indirect?[{id:"unknown",label:`Path unavailable (${impactedClasses.length-direct-indirect})`}]:[])].map(f=><button key={f.id} type="button" aria-pressed={impactFilter===f.id} onClick={()=>{setImpactFilter(f.id);setResultLimit(25);setPathId("");}}>{f.label}</button>)}</div>
              {(()=>{const filtered=impactedClasses.filter(id=>{const h=trace.hops.get(id);return impactFilter==="all" || (impactFilter==="direct"&&h===1) || (impactFilter==="indirect"&&(h??0)>1) || (impactFilter==="unknown"&&!h);});return <>
              {!filtered.length && <p className="empty">No dependents in this category.</p>}
              {filtered.slice(0,resultLimit).map(id=>{const hops=trace.hops.get(id);const role=hops===1?"direct":hops&&hops>1?"indirect":"unknown";const route=hops?dependencyPath(trace.towardTarget,id):[];return <div className="impact-entry" key={id}><button className="impact-entry-button" aria-expanded={pathId===id} onClick={()=>setPathId(pathId===id?"":id)}><Icon name="source"/><span className="impact-class"><strong>{id.split(".").pop()}</strong><small>{id}</small></span><span className={`impact-role ${role}`}>{hops===1?"Direct · 1 hop":hops?`Indirect · ${hops} hops`:"Path unavailable"}</span><span aria-hidden="true">{pathId===id?"−":"+"}</span></button>
              {pathId===id && <div className="impact-evidence"><h3>Dependency path</h3>{route.length?<><div className="impact-route">{route.map((part,i)=><React.Fragment key={`${i}-${part}`}>{i>0&&<span className="impact-route-arrow">↓ depends on</span>}<div className={`impact-route-node ${part===selectedClass?"origin":trace.hops.get(part)===1?"direct":"indirect"}`}><strong>{part.split(".").pop()}</strong><small>{part}</small></div></React.Fragment>)}</div><p>Dependency distance: {hops} {hops===1?"hop":"hops"}. Arrows point toward the class being used.</p><p>Saved dependency: <code>{id}</code> uses <code>{trace.towardTarget.get(id)}</code>.</p></>:<p>The API returned this class, but its route is absent from the saved graph.</p>}</div>}</div>;})}
              {filtered.length>resultLimit && <button className="secondary" onClick={()=>setResultLimit(resultLimit+25)}>Show more classes</button>}
              </>;})()}
            </section></div>}
        </>}
    </div></Workspace>;
}
