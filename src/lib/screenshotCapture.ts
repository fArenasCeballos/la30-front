import type { CapturedScreenshot } from "@/types";

const MAX_PQRS_IMAGE_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set<string>([
  "image/png",
  "image/jpeg",
  "image/webp",
]);

function readFileAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("No se pudo leer la imagen"));
    reader.readAsDataURL(blob);
  });
}

function inlineStyleProperties(source: HTMLElement, target: HTMLElement): void {
  const computed = window.getComputedStyle(source);
  const props = [
    "display",
    "position",
    "box-sizing",
    "width",
    "height",
    "margin-top",
    "margin-right",
    "margin-bottom",
    "margin-left",
    "padding-top",
    "padding-right",
    "padding-bottom",
    "padding-left",
    "background-color",
    "color",
    "border-top-width",
    "border-right-width",
    "border-bottom-width",
    "border-left-width",
    "border-top-style",
    "border-right-style",
    "border-bottom-style",
    "border-left-style",
    "border-top-color",
    "border-right-color",
    "border-bottom-color",
    "border-left-color",
    "border-radius",
    "font-family",
    "font-size",
    "font-weight",
    "line-height",
    "text-align",
    "flex-direction",
    "justify-content",
    "align-items",
    "gap",
    "grid-template-columns",
    "overflow",
    "opacity",
  ];

  const declarations: string[] = [];
  for (const prop of props) {
    const val = computed.getPropertyValue(prop);
    if (val) {
      declarations.push(`${prop}: ${val};`);
    }
  }
  target.setAttribute("style", declarations.join(" "));
}

function cloneNodeWithInlineStyles(
  node: Node,
  budget: { remaining: number },
): Node | null {
  if (budget.remaining <= 0) return null;
  budget.remaining -= 1;

  if (node.nodeType === Node.TEXT_NODE) {
    return node.cloneNode(false);
  }

  if (node.nodeType !== Node.ELEMENT_NODE) {
    return null;
  }

  const el = node as HTMLElement;
  const tag = el.tagName.toLowerCase();
  if (tag === "script" || tag === "noscript" || tag === "iframe") {
    return null;
  }

  // Reemplazar canvas visibles (ej. gráficas Recharts / mapas) por imagen data URL
  if (tag === "canvas") {
    try {
      const dataUrl = (el as HTMLCanvasElement).toDataURL("image/png");
      const img = document.createElement("img");
      img.src = dataUrl;
      inlineStyleProperties(el, img);
      return img;
    } catch {
      const placeholder = document.createElement("div");
      inlineStyleProperties(el, placeholder);
      return placeholder;
    }
  }

  // Evitar bloquear la captura por imágenes externas sin CORS
  if (tag === "img") {
    const src =
      (el as HTMLImageElement).currentSrc || (el as HTMLImageElement).src || "";
    if (src.startsWith("http") && !src.startsWith(window.location.origin)) {
      const box = document.createElement("div");
      inlineStyleProperties(el, box);
      box.style.backgroundColor = "#f1f5f9";
      return box;
    }
  }

  const clone = el.cloneNode(false) as HTMLElement;
  inlineStyleProperties(el, clone);

  if (tag === "input" || tag === "textarea") {
    const val = (el as HTMLInputElement).value;
    if ((el as HTMLInputElement).type === "password") {
      clone.setAttribute("value", "••••••");
    } else if (val) {
      clone.setAttribute("value", val.slice(0, 120));
    }
  }

  for (const child of Array.from(el.childNodes)) {
    if (budget.remaining <= 0) break;
    const clonedChild = cloneNodeWithInlineStyles(child, budget);
    if (clonedChild) {
      clone.appendChild(clonedChild);
    }
  }

  return clone;
}

async function renderDomToPngBlob(
  width: number,
  height: number,
): Promise<Blob | null> {
  if (typeof document === "undefined" || typeof window === "undefined") {
    return null;
  }

  const root = document.getElementById("root") ?? document.body;
  if (!root) return null;

  const cloned = cloneNodeWithInlineStyles(root, { remaining: 950 });
  if (!cloned) return null;

  const wrapper = document.createElement("div");
  wrapper.setAttribute("xmlns", "http://www.w3.org/1999/xhtml");
  wrapper.style.width = `${width}px`;
  wrapper.style.height = `${height}px`;
  wrapper.style.overflow = "hidden";
  wrapper.style.background = "#f8fafc";
  wrapper.appendChild(cloned);

  const serialized = new XMLSerializer().serializeToString(wrapper);
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
      <foreignObject width="100%" height="100%">
        ${serialized}
      </foreignObject>
    </svg>
  `.trim();

  const svgBlob = new Blob([svg], { type: "image/svg+xml;charset=utf-8" });
  const svgUrl = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      const timeoutId = window.setTimeout(() => {
        reject(new Error("Timeout al renderizar snapshot"));
      }, 1800);
      image.onload = () => {
        window.clearTimeout(timeoutId);
        resolve(image);
      };
      image.onerror = () => {
        window.clearTimeout(timeoutId);
        reject(new Error("Error al cargar SVG de captura"));
      };
      image.src = svgUrl;
    });

    const scale = Math.min(1, 1280 / Math.max(width, 1));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(320, Math.round(width * scale));
    canvas.height = Math.max(240, Math.round(height * scale));

    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    const pngBlob = await new Promise<Blob | null>((resolve) => {
      try {
        canvas.toBlob((b) => resolve(b), "image/png", 0.9);
      } catch {
        resolve(null);
      }
    });

    return pngBlob;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
}

async function renderFallbackDiagnosticPngBlob(
  label: string,
  errorBannerText?: string,
): Promise<Blob | null> {
  if (typeof document === "undefined" || typeof window === "undefined") {
    return null;
  }

  const canvas = document.createElement("canvas");
  canvas.width = 1120;
  canvas.height = 680;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  // Fondo suave profesional
  ctx.fillStyle = "#f8fafc";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Encabezado
  ctx.fillStyle = "#0f172a";
  ctx.fillRect(0, 0, canvas.width, 84);
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold 24px system-ui, -apple-system, sans-serif";
  ctx.fillText("La 30 POS • Captura Diagnóstica de Sistema", 36, 42);
  ctx.fillStyle = "#94a3b8";
  ctx.font = "14px system-ui, -apple-system, sans-serif";
  ctx.fillText(
    `${new Date().toLocaleString("es-CO")} · ${window.location.pathname}${window.location.search}`,
    36,
    66,
  );

  // Tarjeta de detalle
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#cbd5e1";
  ctx.lineWidth = 2;
  ctx.fillRect(36, 112, canvas.width - 72, 180);
  ctx.strokeRect(36, 112, canvas.width - 72, 180);

  ctx.fillStyle = "#0f766e";
  ctx.font = "bold 18px system-ui, -apple-system, sans-serif";
  ctx.fillText(label || "Estado de pantalla capturado", 60, 150);

  ctx.fillStyle = "#334155";
  ctx.font = "15px system-ui, -apple-system, sans-serif";
  const summaryLines = (
    errorBannerText || "Captura automática adjunta desde el navegador."
  )
    .slice(0, 320)
    .match(/.{1,92}/g) || ["Sin descripción adicional."];
  summaryLines.slice(0, 4).forEach((line, idx) => {
    ctx.fillText(line, 60, 186 + idx * 24);
  });

  // Extracto visual del texto visible en pantalla
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(36, 316, canvas.width - 72, 324);
  ctx.strokeRect(36, 316, canvas.width - 72, 324);
  ctx.fillStyle = "#475569";
  ctx.font = "bold 14px system-ui, -apple-system, sans-serif";
  ctx.fillText("Contenido visible detectado en la vista:", 60, 350);

  const visibleText = (document.body?.innerText || "")
    .split(/\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 2)
    .slice(0, 9);

  ctx.fillStyle = "#64748b";
  ctx.font = "13px monospace";
  visibleText.forEach((line, idx) => {
    ctx.fillText(`• ${line.slice(0, 95)}`, 60, 382 + idx * 26);
  });

  return new Promise<Blob | null>((resolve) => {
    try {
      canvas.toBlob((b) => resolve(b), "image/png", 0.92);
    } catch {
      resolve(null);
    }
  });
}

/**
 * Captura automáticamente la vista actual del POS sin mostrar diálogos de permisos.
 */
export async function captureAppScreenshot(options?: {
  label?: string;
  errorBannerText?: string;
}): Promise<CapturedScreenshot | null> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return null;
  }

  const width = Math.max(window.innerWidth || 1280, 360);
  const height = Math.max(window.innerHeight || 720, 480);

  let blob = await renderDomToPngBlob(width, height);
  if (!blob || blob.size === 0) {
    blob = await renderFallbackDiagnosticPngBlob(
      options?.label || "Captura automática PQRS",
      options?.errorBannerText,
    );
  }
  if (!blob) return null;

  const previewUrl = await readFileAsDataUrl(blob);
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");

  return {
    id: crypto.randomUUID(),
    fileName: `captura-${timestamp}.png`,
    mimeType: "image/png",
    blob,
    previewUrl,
    sizeBytes: blob.size,
    isAutoCaptured: true,
  };
}

/**
 * Valida y prepara un archivo de imagen seleccionado o pegado por el administrador.
 */
export async function fileToPqrsImage(file: File): Promise<CapturedScreenshot> {
  const mime = file.type || "image/png";
  if (!ALLOWED_MIME_TYPES.has(mime)) {
    throw new Error(
      "Formato no permitido. Solo se aceptan imágenes PNG, JPG o WEBP.",
    );
  }

  if (file.size > MAX_PQRS_IMAGE_BYTES) {
    throw new Error(
      "La imagen supera el límite de 5 MB. Por favor adjunta una captura más ligera.",
    );
  }

  const previewUrl = await readFileAsDataUrl(file);
  const cleanName = file.name
    ? file.name.replace(/[^a-zA-Z0-9._-]/g, "_")
    : `pantallazo-${Date.now()}.png`;

  return {
    id: crypto.randomUUID(),
    fileName: cleanName,
    mimeType: mime as "image/png" | "image/jpeg" | "image/webp",
    blob: file,
    previewUrl,
    sizeBytes: file.size,
    isAutoCaptured: false,
  };
}
