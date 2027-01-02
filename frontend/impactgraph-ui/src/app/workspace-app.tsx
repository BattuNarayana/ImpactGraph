"use client";

import { ArchitectureOverview } from "./architecture-overview";
import { Repositories } from "./repositories";
import { GraphScreen } from "./graph-screen";
import React, {
  useEffect,
  useState,
  useMemo,
  useCallback,
  useRef,
} from "react";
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
import "./explorer-map.css";
import "./impact.css";
import { Workspace, views, Icon, type View } from "./workspace";
import { Changes } from "./changes";
import { Welcome, type Analysis } from "./welcome";
import { Architecture } from "./architecture";
import dagre from "@dagrejs/dagre";
import {
  traceDependents,
  dependencyPath,
  BRANCH_PAGE_SIZE,
  branchKey,
  buildDependencyIndex,
  visibleNeighborhood,
  type BranchLimits,
  type Direction,
} from "@/lib/dependency-explorer";

import Dashboard from "./dashboard";
const API_BASE = "/api/projects";
const BACKEND = (
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080"
).replace(/[/]+$/, "");

async function connectionFailure() {
  try {
    const response = await fetch(BACKEND + "/api/health", {
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
    });
    const status = await response.json();
    if (response.status === 503 && status.message === "DATABASE_UNAVAILABLE")
      return "The backend cannot connect to its database. Check PostgreSQL and retry.";
    if (response.ok && status.success) return "";
  } catch {
    /* Health could not be verified. */
  }
  return (
    "Backend unavailable at " +
    BACKEND +
    ". Check the startup terminal and retry."
  );
}

type ProjectOption = {
  id: number;
  projectName: string;
  projectPath?: string;
  language?: string;
  status?: string;
};

function sourceLabel(file: string, projectPath?: string) {
  const normalized = (file || "").replaceAll("\\", "/");
  const root = projectPath?.replaceAll("\\", "/").replace(/\/+$/, "");
  if (root && normalized.startsWith(root + "/"))
    return normalized.slice(root.length + 1);
  return /^(?:[A-Za-z]:|\/)/.test(normalized)
    ? normalized.split("/").pop() || normalized
    : normalized;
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
  inspected?: boolean;
  distance?: number;
  branches?: { direction: Direction; total: number; shown: number }[];
  toggleBranch?: (direction: Direction, more?: boolean) => void;
  [key: string]: unknown;
};

type ImpactGraphNode = Node<GraphNodeData>;

// ==========================================
// DAGRE AUTOMATIC LAYOUT HELPER
// ==========================================

const cardWidth = 264;
const cardHeight = 112;

function layoutGraph(
  graphNodes: ImpactGraphNode[],
  graphEdges: Edge[],
): ImpactGraphNode[] {
  const graph = new dagre.graphlib.Graph();

  graph.setDefaultEdgeLabel(() => ({}));
  graph.setGraph({
    rankdir: "LR",
    nodesep: 26,
    ranksep: 85,
    marginx: 30,
    marginy: 30,
  });

  graphNodes.forEach((node) => {
    graph.setNode(node.id, { width: cardWidth, height: cardHeight });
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
        x: position.x - cardWidth / 2,
        y: position.y - cardHeight / 2,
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
  <div
    style={{ width: cardWidth, height: cardHeight }}
    className={`graph-card ${data.root ? "root" : ""} ${data.inspected ? "is-inspected" : ""} ${data.isSelected ? "target" : data.isImpacted ? "affected" : ""} ${(data.distance ?? 0) > 1 ? "indirect" : ""}`}
  >
    <Handle type="target" position={Position.Left} />
    <div className="flex items-center justify-between gap-2 text-[11px] graph-meta">
      <span>
        {data.root
          ? "Focus class"
          : data.inspected
            ? "Inspecting"
            : "Java class"}
      </span>
      {data.isSelected ? (
        <span className="graph-role-origin">
          {data.inspected ? "Selected" : "Target"}
        </span>
      ) : data.isImpacted ? (
        <span
          className={`graph-role-impact ${data.distance !== undefined && data.distance > 1 ? "graph-role-indirect" : ""}`}
        >
          {data.distance === 1
            ? "Direct"
            : data.distance
              ? "Indirect"
              : "Affected"}
        </span>
      ) : null}
    </div>
    <p
      title={[id, data.filePath].filter(Boolean).join(" · ")}
      className="truncate text-sm font-semibold graph-label"
    >
      {data.label}
    </p>
    <div className="nodrag nopan igx-branches">
      {data.branches?.map(({ direction, total, shown }) => {
        const label = direction === "dependencies" ? "Uses" : "Used by";
        return (
          <div key={direction} className={"igx-side " + direction}>
            <button
              type="button"
              aria-label={`${shown ? "Collapse" : "Expand"} ${direction} of ${id}`}
              aria-expanded={shown > 0}
              disabled={!total}
              className="graph-branch rounded border px-1.5 py-1 text-[11px] disabled:opacity-40"
              onClick={(event) => {
                event.stopPropagation();
                data.toggleBranch?.(direction);
              }}
            >
              {shown ? "−" : "+"} {label} {total}
            </button>
            {shown > 0 && shown < total && (
              <button
                type="button"
                aria-label={`More ${direction} of ${id}`}
                className="graph-more"
                title={`Show more ${direction} (${shown} of ${total} visible here)`}
                onClick={(event) => {
                  event.stopPropagation();
                  data.toggleBranch?.(direction, true);
                }}
              >
                <span aria-hidden="true">…</span>
              </button>
            )}
          </div>
        );
      })}
    </div>
    <Handle type="source" position={Position.Right} />
  </div>
);

type CameraMemory = { key: string; viewport: Viewport } | null;
function FrameNeighborhood({
  layout,
  scope,
  memoryRef,
  focusId,
}: {
  focusId: string | null | undefined;
  layout: ImpactGraphNode[];
  scope: string;
  memoryRef: React.RefObject<CameraMemory>;
}) {
  const width = useStore((state) => state.width);
  const height = useStore((state) => state.height);
  const { setViewport, setCenter, zoomIn, zoomOut, fitView } = useReactFlow();
  const zoom = useStore((state) => state.transform[2]);
  const focus = layout.find((n) => n.id === focusId) ?? layout[0];
  const focusPoint = useRef({ x: 0, y: 0 });
  useEffect(() => {
    if (focus)
      focusPoint.current = {
        x: focus.position.x + cardWidth / 2,
        y: focus.position.y + cardHeight / 2,
      };
  }, [focus]);
  const ready = useStore((state) => !!state.panZoom);
  const activeKey = useRef("");
  useOnViewportChange({
    onEnd(viewport) {
      if (activeKey.current)
        memoryRef.current = { key: activeKey.current, viewport };
    },
  });
  const bounds = useMemo(
    () =>
      getNodesBounds(
        layout.map((node) => ({
          ...node,
          width: cardWidth,
          height: cardHeight,
        })),
      ),
    [layout],
  );
  const { x, y, width: graphWidth, height: graphHeight } = bounds;
  useEffect(() => {
    if (!ready || !width || !height || !graphWidth || !graphHeight) return;
    const viewport = getViewportForBounds(
      { x, y, width: graphWidth, height: graphHeight },
      width,
      height,
      0.01,
      1.15,
      0.15,
    );
    if (viewport.zoom < 0.8) {
      viewport.zoom = 0.95;
      viewport.x = width / 2 - focusPoint.current.x * viewport.zoom;
      viewport.y = height / 2 - focusPoint.current.y * viewport.zoom;
    }
    const key = JSON.stringify([
      scope,
      width,
      height,
      x,
      y,
      graphWidth,
      graphHeight,
    ]);
    activeKey.current = key;
    void setViewport(
      memoryRef.current?.key === key ? memoryRef.current.viewport : viewport,
    );
    return () => {
      activeKey.current = "";
    };
  }, [
    ready,
    graphHeight,
    graphWidth,
    height,
    memoryRef,
    scope,
    setViewport,
    width,
    x,
    y,
  ]);
  return (
    <>
      <Panel
        position="bottom-left"
        className="ig-camera"
        aria-label="Graph controls"
      >
        <button
          type="button"
          aria-label="Zoom out"
          onClick={() => void zoomOut()}
        >
          −
        </button>
        <output>{Math.round(zoom * 100)}%</output>
        <button
          type="button"
          aria-label="Zoom in"
          onClick={() => void zoomIn()}
        >
          +
        </button>
        <button
          type="button"
          onClick={() =>
            void fitView({ padding: 0.12, minZoom: 0.01, maxZoom: 1.15 })
          }
        >
          Fit all
        </button>
        <button
          type="button"
          onClick={() => {
            if (focus)
              void setCenter(
                focus.position.x + cardWidth / 2,
                focus.position.y + cardHeight / 2,
                {
                  zoom: 1,
                },
              );
          }}
        >
          Center class
        </button>
      </Panel>
    </>
  );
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
  const [serverTrace, setServerTrace] = useState<ReturnType<
    typeof traceDependents
  > | null>(null);
  const [impactedClasses, setImpactedClasses] = useState<string[]>([]);
  const [analyzing, setAnalyzing] = useState(false);
  const [impactError, setImpactError] = useState("");
  const [analysisComplete, setAnalysisComplete] = useState(false);
  const [nodeSearchQuery, setNodeSearchQuery] = useState("");
  const [focusRoot, setFocusRoot] = useState<string | null>(null);
  const [inspectedId, setInspectedId] = useState<string | null>(null);
  const [manualLimits, setBranchLimits] = useState<BranchLimits | null>(null);

  const nodeTypes = useMemo(() => ({ custom: CustomNetworkNode }), []);
  const [projects, setProjects] = useState<ProjectOption[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<number | null>(null);
  const [loadingProjects, setLoadingProjects] = useState(true);
  const [listError, setListError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const API =
    activeProjectId === null ? null : `${API_BASE}/${activeProjectId}`;

  useEffect(() => {
    const controller = new AbortController();
    async function loadProjects() {
      const timer = setTimeout(() => controller.abort("timeout"), 15000);
      try {
        const response = await fetch(API_BASE, { signal: controller.signal });
        if (!response.ok)
          throw new Error(`Could not load projects (${response.status}).`);
        const saved: ProjectOption[] = await response.json();
        if (controller.signal.aborted) return;
        const ordered = [...saved].sort((a, b) => b.id - a.id);
        setListError("");
        if (attempt === 0) setLoading(ordered.length > 0);
        setProjects(ordered);
        setActiveProjectId((current) =>
          ordered.some((p) => p.id === current)
            ? current
            : (ordered[0]?.id ?? null),
        );
      } catch {
        if (controller.signal.aborted && controller.signal.reason !== "timeout")
          return;
        const reason = await connectionFailure();
        if (!disposed) {
          setListError(
            reason ||
              "Repository retrieval failed. The backend is reachable but the list could not be loaded.",
          );
          setLoading(false);
        }
      } finally {
        clearTimeout(timer);
        if (!disposed) setLoadingProjects(false);
      }
    }

    let disposed = false;
    void loadProjects();
    return () => {
      disposed = true;
      controller.abort();
    };
  }, [attempt]);

  const applyHighlights = useCallback(
    (
      graphNodes: ImpactGraphNode[],
      selected: string,
      impacted: string[],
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
    [],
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
          "Could not load graph. Check that the backend is running.",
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
          filePath: sourceLabel(
            item.filePath,
            projects.find((p) => p.id === activeProjectId)?.projectPath,
          ),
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
          stats.totalDependencies ?? graph.edges.length,
        ),
      });
    } catch (err) {
      if (signal?.aborted) return;
      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong while loading the graph.",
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
      setBranchLimits(null);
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
          if (
            hops.has(className) ||
            !Number.isInteger(distance) ||
            hops.get(nextHop) !== distance - 1 ||
            classification !== (distance === 1 ? "DIRECT" : "INDIRECT")
          ) {
            throw new Error("Inconsistent impact paths. Rescan and try again.");
          }
          hops.set(className, distance);
          towardTarget.set(className, nextHop);
        }
        setServerTrace({ hops, towardTarget });
      }
      setImpactedClasses(impacted);
      setAnalysisComplete(true);
      if (project)
        setHistory((previous) =>
          [
            { project: project.projectName, target, count: impacted.length },
            ...previous,
          ].slice(0, 4),
        );
    } catch (err) {
      setImpactError(
        err instanceof Error ? err.message : "Impact analysis failed.",
      );
    } finally {
      setAnalyzing(false);
    }
  }

  async function importGitHubRepository() {
    const url = repoUrl.trim();

    if (loadingProjects || loading || scanning || analyzing || repoScanning)
      return;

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
            `Repository import failed (${response.status}).`,
        );
      }

      if (
        !result ||
        typeof result.projectId !== "number" ||
        typeof result.projectName !== "string"
      ) {
        throw new Error("The backend did not return a valid project ID.");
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
      const detail =
        err instanceof TypeError
          ? "Check saved repositories before trying again."
          : err instanceof Error
            ? err.message
            : "Check the GitHub URL.";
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
    setBranchLimits(null);
    setNodeSearchQuery("");
    setSummary(initialSummary);
    setLoading(id !== null);
    setTargetQuery("");
    setActiveProjectId(id);
  }

  function handleClassChange(value: string, refocus = true) {
    if (analyzing || scanning || repoScanning || loading) return;
    setSelectedClass(value);
    setInspectedId(value || null);
    if (refocus) {
      setFocusRoot(value || null);
      setBranchLimits(null);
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

  const busy =
    loadingProjects || loading || scanning || analyzing || repoScanning;

  const nodeById = useMemo(
    () => new Map(nodes.map((node) => [node.id, node])),
    [nodes],
  );
  const index = useMemo(
    () => buildDependencyIndex(nodeById.keys(), edges),
    [nodeById, edges],
  );
  // A project may start with an isolated Spring entry point.
  const starter = useMemo(() => {
    let best: string | null = null;
    let degree = -1;
    for (const id of index.nodes) {
      const score =
        (index.dependencies.get(id)?.length ?? 0) +
        (index.dependents.get(id)?.length ?? 0);
      if (score > degree || (score === degree && best !== null && id < best)) {
        degree = score;
        best = id;
      }
    }
    return { id: best, connected: degree > 0 };
  }, [index]);
  const rootId =
    focusRoot && index.nodes.has(focusRoot) ? focusRoot : starter.id;
  const starterLimits = useMemo(() => {
    const limits = new Map<string, number>();
    if (rootId) {
      for (const direction of ["dependencies", "dependents"] as const) {
        const size = index[direction].get(rootId)?.length ?? 0;
        if (size) limits.set(branchKey(rootId, direction), Math.min(size, 3));
      }
    }
    return limits;
  }, [rootId, index]);
  const branchLimits = manualLimits ?? starterLimits;
  const neighborhood = useMemo(
    () => visibleNeighborhood(index, rootId, branchLimits),
    [index, rootId, branchLimits],
  );
  const positioned = useMemo(
    () =>
      layoutGraph(
        neighborhood.nodeIds.flatMap((id) => {
          const node = nodeById.get(id);
          return node ? [node] : [];
        }),
        neighborhood.edges,
      ),
    [neighborhood, nodeById],
  );
  const trace = useMemo(
    () =>
      analysisComplete && serverTrace
        ? serverTrace
        : traceDependents(index, selectedClass),
    [analysisComplete, serverTrace, index, selectedClass],
  );
  const visibleIds = useMemo(
    () => new Set(neighborhood.nodeIds),
    [neighborhood],
  );
  const inspector =
    inspectedId && visibleIds.has(inspectedId) ? inspectedId : rootId;

  const setBranch = useCallback(
  (id: string, direction: Direction, more: boolean) => {
    setInspectedId(id);
    const key = branchKey(id, direction);

    setBranchLimits((current) => {
      const next = new Map(current ?? starterLimits);
      const shown = next.get(key) ?? 0;

      if (!more && shown > 0) next.delete(key);
      else next.set(key, shown + BRANCH_PAGE_SIZE);

      return next;
    });
  },
  [starterLimits],
);
  const visibleNodes = useMemo(
    () =>
      applyHighlights(
        positioned,
        selectedClass,
        analysisComplete ? impactedClasses : [],
      ).map((node) => ({
        ...node,
        data: {
          ...node.data,
          root: node.id === rootId,
          inspected: node.id === inspector,
          distance: node.data.isImpacted ? trace.hops.get(node.id) : undefined,
          branches: (["dependencies", "dependents"] as const).map(
            (direction) => ({
              direction,
              total: index[direction].get(node.id)?.length ?? 0,
              shown: branchLimits.get(branchKey(node.id, direction)) ?? 0,
            }),
          ),
          toggleBranch: (direction: Direction, more = false) =>
            setBranch(node.id, direction, more),
        },
      })),
    [
      analysisComplete,
      applyHighlights,
      branchLimits,
      impactedClasses,
      index,
      positioned,
      inspector,
      rootId,
      selectedClass,
      trace,
      setBranch,
    ],
  );

  const [view, setView] = useState<View>("dashboard");
  const [history, setHistory] = useState<Analysis[]>([]);
  const [compact, setCompact] = useState(false);
  const [removedNotice, setRemovedNotice] = useState("");
  const [repoFilter, setRepoFilter] = useState("");
  const [resultLimit, setResultLimit] = useState(25);
  const [targetQuery, setTargetQuery] = useState("");
  const [resultQuery, setResultQuery] = useState("");
  const [order, setOrder] = useState("distance");
  const [targetLimit, setTargetLimit] = useState(12);
  const [impactFilter, setImpactFilter] = useState("all");
  const [pathId, setPathId] = useState("");
  const project = projects.find((p) => p.id === activeProjectId);
  const details = inspector ? nodeById.get(inspector) : undefined;
  const directory = useMemo(
    () =>
      [...nodeById.keys()].sort(
        (a, b) =>
          (index.dependents.get(b)?.length ?? 0) -
            (index.dependents.get(a)?.length ?? 0) || a.localeCompare(b),
      ),
    [index, nodeById],
  );
  const matches = useMemo(
    () =>
      directory.filter((id) =>
        id.toLowerCase().includes(nodeSearchQuery.trim().toLowerCase()),
      ),
    [directory, nodeSearchQuery],
  );

  const direct = impactedClasses.filter(
    (id) => trace.hops.get(id) === 1,
  ).length;
  const indirect = impactedClasses.filter(
    (id) => (trace.hops.get(id) ?? 0) > 1,
  ).length;

  const targets = useMemo(() => {
    const q = targetQuery.trim().toLowerCase();
    if (!q) return [];
    const found = directory.filter((id) => id.toLowerCase().includes(q));
    const exact = found.findIndex((id) => id.toLowerCase() === q);
    if (exact > 0) found.unshift(...found.splice(exact, 1));
    return found;
  }, [targetQuery, directory]);

  function chooseTarget(id: string) {
    if (busy) return;
    handleClassChange(id, false);
    setTargetQuery("");
    setTargetLimit(12);
  }
  const unavailable = impactedClasses.length - direct - indirect;
  const categories: [string, string, number][] = [
    ["all", "Potentially affected", impactedClasses.length],
    ["direct", "Direct dependents", direct],
    ["indirect", "Indirect dependents", indirect],
  ];
  if (unavailable)
    categories.push(["unknown", "Path unavailable", unavailable]);
  function kind(id: string) {
    const h = trace.hops.get(id);
    return h === 1 ? "direct" : (h ?? 0) > 1 ? "indirect" : "unknown";
  }
  const results = useMemo(() => {
    if (view !== "impact" || !analysisComplete) return [];
    const q = resultQuery.trim().toLowerCase();
    return impactedClasses
      .filter((id) => {
        const h = trace.hops.get(id);
        const category =
          h === 1 ? "direct" : (h ?? 0) > 1 ? "indirect" : "unknown";
        return (
          (impactFilter === "all" || category === impactFilter) &&
          id.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (order !== "name") {
          const x = trace.hops.get(a),
            y = trace.hops.get(b);
          if (!!x !== !!y) return x ? -1 : 1;
          if (x && y && x !== y) return order === "far" ? y - x : x - y;
        }
        return (
          (a.split(".").pop() ?? a).localeCompare(b.split(".").pop() ?? b) ||
          a.localeCompare(b)
        );
      });
  }, [
    view,
    analysisComplete,
    resultQuery,
    impactFilter,
    impactedClasses,
    order,
    trace,
  ]);

  function focus(id: string) {
    handleClassChange(id);
    setNodeSearchQuery("");
    setView("explorer");
  }
  function analyze(id: string) {
    if (busy || !id) return;
    setSelectedClass(id);
    setResultLimit(25);
    setTargetQuery("");
    setResultQuery("");
    setImpactFilter("all");
    setPathId("");
    setView("impact");
    void analyzeImpact(id);
  }
  const search = (
    <label className="search">
      <Icon name="search" />
      <input
        aria-label="Search classes"
        placeholder="Find a class or package"
        value={nodeSearchQuery}
        onChange={(e) => setNodeSearchQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") setNodeSearchQuery("");
          if (
            e.key === "Enter" &&
            !busy &&
            !e.nativeEvent.isComposing &&
            matches.length
          ) {
            focus(matches[0]);
          }
        }}
      />
    </label>
  );
  const searchResults = nodeSearchQuery.trim() && (
    <div className="matches">
      {matches.length ? (
        matches.slice(0, 20).map((id) => (
          <button key={id} disabled={busy} onClick={() => focus(id)}>
            <strong>{id.split(".").pop()}</strong>
            <small>{id}</small>
          </button>
        ))
      ) : (
        <p>No matching classes.</p>
      )}
    </div>
  );
  const activity = loadingProjects
    ? "Loading repositories…"
    : repoScanning
      ? "Importing and scanning Java source…"
      : scanning
        ? "Rebuilding the dependency graph…"
        : loading
          ? "Loading architecture…"
          : analyzing
            ? "Tracing affected classes…"
            : "";
  const connection = listError ? (
    <div className="notice error" role="alert">
      {listError}{" "}
      {projects.length > 0 && "Showing previously loaded repositories."}
      <button
        disabled={busy}
        onClick={() => {
          setLoadingProjects(true);
          setRepoError("");
          setAttempt((n) => n + 1);
        }}
      >
        Retry connection
      </button>
    </div>
  ) : null;
  if (view === "changes")
    return (
      <Workspace
        view={view}
        navigate={setView}
        collapsed={compact}
        toggle={() => setCompact(!compact)}
        project={project?.projectName || "Workspace"}
      >
        <div className="surface">
          <div className="page-heading">
            <div>
              <h1>Change Intelligence</h1>
              <p>
                Compare committed source and trace potential consequences across
                both revisions.
              </p>
            </div>
          </div>
          {connection}
          <label className="block my-4">
            Repository
            <select
              className="w-full"
              aria-label="Comparison repository"
              value={activeProjectId ?? ""}
              disabled={busy}
              onChange={(e) => changeProject(Number(e.target.value))}
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.projectName}
                </option>
              ))}
            </select>
          </label>
          {API ? (
            <Changes key={API} api={API + "/changes"} />
          ) : (
            !listError &&
            !loadingProjects && (
              <button
                className="primary"
                onClick={() => setView("repositories")}
              >
                Import a repository
              </button>
            )
          )}
        </div>
      </Workspace>
    );
  if (
    view === "dashboard" ||
    view === "guide" ||
    view === "about" ||
    view === "docs"
  ) {
    return (
      <Workspace
        view={view}
        navigate={setView}
        collapsed={compact}
        toggle={() => setCompact(!compact)}
        project={view === "docs" ? "Resources" : "General"}
      >
        <div className="surface" key={view}>
          {view === "dashboard" && connection}
          {view === "dashboard" ? (
            <Dashboard
              projects={projects}
              current={project}
              summary={summary}
              directory={directory}
              dependents={index.dependents}
              history={history}
              ready={!listError && !loading && !loadingProjects && !error}
              busy={busy}
              navigate={setView}
              focus={focus}
              open={(id, destination) => {
                changeProject(id);
                setView(destination);
              }}
            />
          ) : (
            <Welcome
              view={view}
              navigate={setView}
              projects={projects}
              current={project}
              summary={summary}
              history={history}
              ready={!listError && !loading && !loadingProjects && !error}
              busy={busy}
              open={(id, destination) => {
                changeProject(id);
                setView(destination);
              }}
            />
          )}
          {error && view === "dashboard" && (
            <p className="notice error" role="alert">
              {error}{" "}
              <button onClick={() => window.location.reload()}>Retry</button>
            </p>
          )}
        </div>
      </Workspace>
    );
  }
  const title = views[view];
  const descriptions = {
    repositories: "Import a public GitHub repository or open a saved analysis.",
    overview:
      "Explore the structure of your Java codebase and the classes other components rely on.",
    explorer: "Follow dependencies and trace the classes that use them.",
    impact:
      "Review which classes depend on a proposed change, and how the change reaches them.",
  };
  return (
    <Workspace
      view={view}
      navigate={setView}
      collapsed={compact}
      toggle={() => setCompact(!compact)}
      project={project?.projectName || "Workspace"}
    >
      <div className="surface">
        <div className="page-heading">
          <div>
            <h1>{title}</h1>
            <p>{descriptions[view]}</p>
          </div>
          {view !== "repositories" && project && (
            <button className="secondary" disabled={busy} onClick={rescan}>
              Rescan project
            </button>
          )}
        </div>
        {connection}
        {activity && (
          <p className="notice" role="status">
            {activity}
          </p>
        )}
        {error && (
          <div className="notice error" role="alert">
            {error}{" "}
            <button
              disabled={busy}
              onClick={() =>
                API ? void loadGraph() : window.location.reload()
              }
            >
              Retry
            </button>
          </div>
        )}
        {view === "repositories" ? (
          <Repositories
            projects={projects}
            activeProjectId={activeProjectId}
            repoUrl={repoUrl}
            setRepoUrl={setRepoUrl}
            repoFilter={repoFilter}
            setRepoFilter={setRepoFilter}
            repoError={repoError}
            removedNotice={removedNotice}
            loadingProjects={loadingProjects}
            repoScanning={repoScanning}
            busy={busy}
            listError={listError}
            apiBase={API_BASE}
            onImport={async () => {
              setRemovedNotice("");
              setRepoFilter("");
              await importGitHubRepository();
            }}
            onOpen={(id, destination) => {
              changeProject(id);
              setView(destination);
              window.scrollTo(0, 0);
            }}
            onRemove={(project) => {
              const remaining = projects.filter(
                (item) => item.id !== project.id,
              );

              setProjects(remaining);

              if (project.id === activeProjectId) {
                setError("");
                changeProject(remaining[0]?.id ?? null);
              }

              if (!remaining.length) {
                setRepoFilter("");
              }

              setRemovedNotice(
                project.projectName + " was removed from ImpactGraph.",
              );
            }}
          />
        ) : !project ? (
          !listError &&
          !activity &&
          !error && (
            <div className="panel empty">
              <h2>Start with a repository</h2>
              <p>Import Java source to build its dependency graph.</p>
              <button
                className="primary"
                onClick={() => setView("repositories")}
              >
                Open repositories
              </button>
            </div>
          )
        ) : loading ||
          loadingProjects ||
          (error && !nodes.length) ? null : view === "overview" ? (
          <>
            <ArchitectureOverview
              key={project.id}
              directory={directory}
              dependencies={index.dependencies}
              dependents={index.dependents}
              links={summary.totalDependencies}
              busy={busy}
              focus={focus}
              analyze={analyze}
            />
            {API && (
              <Architecture
                key={API}
                api={API}
                classes={index.nodes}
                edges={edges}
                focus={focus}
              />
            )}
          </>
        ) : view === "explorer" ? (
          <>
            {API && (
              <Architecture
                key={API}
                api={API}
                classes={index.nodes}
                edges={edges}
                focus={focus}
              />
            )}
            <div className="explore-grid igx">
              <GraphScreen
                count={visibleNodes.length + " of " + nodes.length + " visible"}
              >
                <div className="tools">
                  <div className="finder">
                    {search}
                    {searchResults}
                  </div>
                  {starter.connected && starter.id && (
                    <button
                      type="button"
                      className="secondary"
                      disabled={busy}
                      onClick={() => {
                        if (starter.id) focus(starter.id);
                      }}
                    >
                      Reset map
                    </button>
                  )}
                  <button
                    type="button"
                    className="secondary"
                    disabled={!branchLimits.size}
                    onClick={() => {
                      setBranchLimits(new Map());
                      setInspectedId(rootId);
                    }}
                  >
                    Collapse all
                  </button>
                </div>
                {rootId && starterLimits.size === 0 && (
                  <div role="status" className="igx-empty">
                    {starter.connected
                      ? "This class has no recorded links. Choose Reset map to explore connected classes."
                      : "No class dependencies were recorded in this graph. Try Discover services to check for service links."}
                  </div>
                )}
                <div className="canvas">
                  {nodes.length ? (
                    <ReactFlow
                      key={activeProjectId + "-" + rootId}
                      nodes={visibleNodes}
                      edges={neighborhood.edges.map((edge) => {
                        const relation =
                          edge.source === inspector
                            ? "out"
                            : edge.target === inspector
                              ? "in"
                              : "other";
                        const color =
                          relation === "out"
                            ? "#65d6ef"
                            : relation === "in"
                              ? "#ffbe70"
                              : "#67728f";
                        return {
                          ...edge,
                          className: "igx-" + relation,
                          style: {
                            ...edge.style,
                            stroke: color,
                            strokeWidth: relation === "other" ? 1.3 : 2,
                          },
                          markerEnd: {
                            type: MarkerType.ArrowClosed,
                            color,
                            width: 17,
                            height: 17,
                          },
                        };
                      })}
                      nodeTypes={nodeTypes}
                      onNodeClick={(_, node) => {
                        if (node.id !== selectedClass || node.id !== inspector)
                          handleClassChange(node.id, false);
                      }}
                      nodesConnectable={false}
                      nodesFocusable={true}
                      nodesDraggable={false}
                      minZoom={0.01}
                    >
                      <Background color="#353950" gap={22} size={1} />
                      <FrameNeighborhood
                        focusId={inspector}
                        layout={positioned}
                        scope={JSON.stringify([
                          activeProjectId,
                          rootId,
                          [...branchLimits],
                        ])}
                        memoryRef={camera}
                      />
                    </ReactFlow>
                  ) : (
                    <p className="empty">
                      No classes in this saved graph. Rescan to check the
                      source.
                    </p>
                  )}
                </div>
                <footer className="map-caption">
                  <span className="igx-in-text">Used by →</span>
                  <strong>Inspected class</strong>
                  <span className="igx-out-text">→ Uses</span>
                  <span>Arrows point to dependencies.</span>
                </footer>
              </GraphScreen>
              <aside className="panel inspector">
                <div className="bar">
                  <h2>Class inspector</h2>
                </div>
                {details && inspector ? (
                  <div className="inset">
                    <span className="kind">
                      <Icon name="source" /> Java class
                    </span>
                    <h3>{details.data.label}</h3>
                    <code>{inspector}</code>
                    <div className="igx-stats">
                      <div className="igx-in-text">
                        <strong>
                          {index.dependents.get(inspector)?.length ?? 0}
                        </strong>
                        Used by
                      </div>
                      <div className="igx-out-text">
                        <strong>
                          {index.dependencies.get(inspector)?.length ?? 0}
                        </strong>
                        Uses
                      </div>
                    </div>
                    <div className="igx-file">
                      <small>Source file</small>
                      {details.data.filePath || "Unavailable"}
                    </div>
                    <button
                      className="primary"
                      disabled={busy}
                      onClick={() => analyze(inspector)}
                    >
                      Analyze impact →
                    </button>
                    {inspector !== rootId && (
                      <button
                        className="secondary"
                        onClick={() => focus(inspector)}
                      >
                        Make focus class
                      </button>
                    )}
                    {(["dependents", "dependencies"] as const).map(
                      (direction) => {
                        const peers = index[direction].get(inspector) ?? [];
                        if (!peers.length) return null;
                        return (
                          <details className="igx-peers" key={direction}>
                            <summary>
                              {direction === "dependencies"
                                ? "Uses"
                                : "Used by"}{" "}
                              ({peers.length})
                            </summary>
                            <div>
                              {peers.map(({ peer }) => (
                                <button
                                  type="button"
                                  key={peer}
                                  disabled={busy}
                                  title={peer}
                                  aria-label={"Focus " + peer}
                                  onClick={() => focus(peer)}
                                >
                                  {peer}
                                </button>
                              ))}
                            </div>
                          </details>
                        );
                      },
                    )}
                  </div>
                ) : (
                  <p className="empty">Choose a class to inspect.</p>
                )}
              </aside>
            </div>
          </>
        ) : (
          <div className="ig-impact">
            <section className="ip-target">
              <div className="ip-title">
                <h2>Change target</h2>
                <small>{directory.length} classes</small>
              </div>
              <div className="ip-controls">
                <div className="ip-search">
                  <Icon name="search" />
                  <input
                    type="search"
                    aria-label="Search target classes"
                    placeholder="Search by class or package"
                    value={targetQuery}
                    disabled={busy}
                    onChange={(e) => {
                      setTargetQuery(e.target.value);
                      setTargetLimit(12);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") setTargetQuery("");
                      if (
                        e.key === "Enter" &&
                        !e.nativeEvent.isComposing &&
                        targets.length
                      )
                        chooseTarget(targets[0]);
                    }}
                  />
                </div>
                <button
                  type="button"
                  className="ip-run"
                  disabled={busy || !selectedClass || !!targetQuery.trim()}
                  onClick={() => analyze(selectedClass)}
                >
                  <Icon name="impact" />
                  {analyzing ? "Analyzing…" : "Analyze impact"}
                </button>
              </div>
              {targetQuery.trim() ? (
                <div className="ip-options">
                  <small role="status">
                    {targets.length} matches · Select a class or press Enter for
                    the first match
                  </small>
                  {targets.slice(0, targetLimit).map((id) => (
                    <button
                      key={id}
                      disabled={busy}
                      type="button"
                      onClick={() => chooseTarget(id)}
                    >
                      <span>{id}</span>
                      <small>
                        {index.dependents.get(id)?.length ?? 0} direct
                      </small>
                    </button>
                  ))}
                  {targets.length > targetLimit && (
                    <button
                      type="button"
                      onClick={() => setTargetLimit((n) => n + 25)}
                    >
                      Show more matches
                    </button>
                  )}
                </div>
              ) : selectedClass ? (
                <div className="ip-selection">
                  <Icon name="source" />
                  <div>
                    <strong>{selectedClass.split(".").pop()}</strong>
                    <small>{selectedClass}</small>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => chooseTarget("")}
                  >
                    Clear
                  </button>
                </div>
              ) : (
                <div className="ip-suggestions">
                  <small>
                    {directory.length
                      ? "Suggested targets · direct dependents"
                      : "No classes found. Rescan this repository."}
                  </small>
                  {directory.slice(0, 3).map((id) => (
                    <button
                      type="button"
                      title={id}
                      key={id}
                      disabled={busy}
                      onClick={() => chooseTarget(id)}
                    >
                      {id.split(".").pop()} ·{" "}
                      {index.dependents.get(id)?.length ?? 0}
                    </button>
                  ))}
                </div>
              )}
            </section>
            {impactError && (
              <p role="alert" className="notice error">
                {impactError}
              </p>
            )}
            {analysisComplete && (
              <>
                <section className="ip-report">
                  <div className="ip-title">
                    <h2>Impact summary</h2>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setFocusRoot(selectedClass);
                        setInspectedId(selectedClass);
                        setBranchLimits(null);
                        setNodeSearchQuery("");
                        setView("explorer");
                        window.scrollTo(0, 0);
                      }}
                    >
                      View target in graph →
                    </button>
                  </div>
                  <div
                    className="ip-metrics"
                    role="group"
                    aria-label="Filter by dependency distance"
                  >
                    {categories.map(([key, label, value]) => (
                      <button
                        type="button"
                        key={key}
                        data-kind={key}
                        aria-pressed={impactFilter === key}
                        onClick={() => {
                          setImpactFilter(key);
                          setPathId("");
                          setResultLimit(25);
                        }}
                      >
                        <span>{label}</span>
                        <strong>{value.toLocaleString()}</strong>
                      </button>
                    ))}
                  </div>
                  {impactedClasses.length > 0 ? (
                    <div className="ip-distribution" aria-hidden="true">
                      {categories
                        .slice(1)
                        .map(([key, , value]) =>
                          value > 0 ? (
                            <span
                              key={key}
                              data-kind={key}
                              style={{ flex: value }}
                            />
                          ) : null,
                        )}
                    </div>
                  ) : (
                    <div className="ip-zero" role="status">
                      <strong>No dependents found</strong>
                      <p>
                        The analysis found no classes that depend on this target
                        in the saved graph.
                      </p>
                    </div>
                  )}
                  <p>
                    Direct dependents are one hop away. Indirect dependents are
                    two or more hops away. Static links show possible impact.
                    Runtime behavior may differ.
                  </p>
                </section>
                {!!impactedClasses.length && (
                  <section className="ip-results">
                    <div className="ip-title">
                      <h2>Impact paths</h2>
                      <small role="status">
                        {results.length} of {impactedClasses.length} classes
                      </small>
                    </div>
                    <div className="ip-controls">
                      <div className="ip-search">
                        <Icon name="search" />
                        <input
                          type="search"
                          aria-label="Filter affected classes"
                          placeholder="Search affected classes…"
                          value={resultQuery}
                          onChange={(e) => {
                            setResultQuery(e.target.value);
                            setPathId("");
                            setResultLimit(25);
                          }}
                        />
                      </div>
                      <select
                        aria-label="Order affected classes"
                        value={order}
                        onChange={(e) => {
                          setOrder(e.target.value);
                          setPathId("");
                          setResultLimit(25);
                        }}
                      >
                        <option value="distance">Nearest first</option>
                        <option value="far">Farthest first</option>
                        <option value="name">Class name A–Z</option>
                      </select>
                    </div>
                    {!results.length && (
                      <div className="ip-zero">
                        No classes match these filters.{" "}
                        <button
                          type="button"
                          onClick={() => {
                            setResultQuery("");
                            setImpactFilter("all");
                            setResultLimit(25);
                          }}
                        >
                          Clear filters
                        </button>
                      </div>
                    )}
                    {results.slice(0, resultLimit).map((id) => {
                      const hops = trace.hops.get(id);
                      const open = pathId === id;
                      const route =
                        open && hops
                          ? dependencyPath(trace.towardTarget, id)
                          : [];
                      return (
                        <article key={id}>
                          <button
                            type="button"
                            className="ip-entry"
                            aria-expanded={open}
                            onClick={() => setPathId(open ? "" : id)}
                          >
                            <span>
                              <strong>{id.split(".").pop()}</strong>
                              <small>{id}</small>
                            </span>
                            <span data-kind={kind(id)}>
                              {hops === 1
                                ? "Direct · 1 hop"
                                : hops
                                  ? `Indirect · ${hops} hops`
                                  : "Path unavailable"}
                            </span>
                            <b aria-hidden="true">{open ? "−" : "+"}</b>
                          </button>
                          {open && (
                            <div className="ip-evidence">
                              {route.length ? (
                                <>
                                  <p>
                                    Each arrow points to the class used by the
                                    one above it.
                                  </p>
                                  <ol>
                                    {route.map((part, i) => (
                                      <li
                                        key={part}
                                        data-kind={
                                          part === selectedClass
                                            ? "all"
                                            : kind(part)
                                        }
                                      >
                                        {i > 0 && <small>↓ depends on</small>}
                                        <div>
                                          <strong>
                                            {part.split(".").pop()}
                                            {part === selectedClass
                                              ? " · Target"
                                              : ""}
                                          </strong>
                                          <small>{part}</small>
                                        </div>
                                      </li>
                                    ))}
                                  </ol>
                                  <p>
                                    First dependency · <code>{id}</code> uses{" "}
                                    <code>{trace.towardTarget.get(id)}</code>.
                                  </p>
                                </>
                              ) : (
                                <p>
                                  The backend reported this class, but the saved
                                  graph does not supply a dependency path.
                                </p>
                              )}
                            </div>
                          )}
                        </article>
                      );
                    })}
                    {results.length > resultLimit && (
                      <button
                        type="button"
                        className="ip-more"
                        onClick={() => setResultLimit((n) => n + 25)}
                      >
                        Show {Math.min(25, results.length - resultLimit)} more
                        classes
                      </button>
                    )}
                  </section>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </Workspace>
  );
}
