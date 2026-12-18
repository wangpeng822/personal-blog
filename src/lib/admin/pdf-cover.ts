import { buildPdfFirstPageCoverName } from './files';

const MAX_COVER_WIDTH = 900;
const MAX_COVER_HEIGHT = 1300;
const MAX_RENDER_SCALE = 8;

type PdfJsModule = typeof import('pdfjs-dist');

let pdfJsPromise: Promise<PdfJsModule> | undefined;

async function loadPdfJs(): Promise<PdfJsModule> {
  if (!pdfJsPromise) {
    pdfJsPromise = Promise.all([
      import('pdfjs-dist'),
      import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
    ])
      .then(([pdfjs, worker]) => {
        pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
        return pdfjs;
      })
      .catch((error: unknown) => {
        pdfJsPromise = undefined;
        throw error;
      });
  }

  return pdfJsPromise;
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  type: string,
  quality?: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob(resolve, type, quality);
  });
}

export async function renderPdfFirstPageCover(
  bytes: Uint8Array,
  pdfName: string,
): Promise<File> {
  const pdfjs = await loadPdfJs();
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(bytes),
    verbosity: 0,
  });

  try {
    const pdf = await loadingTask.promise;
    let page: Awaited<ReturnType<typeof pdf.getPage>> | undefined;

    try {
      if (pdf.numPages < 1) {
        throw new Error('PDF 中没有可用的页面，无法生成首页封面');
      }

      page = await pdf.getPage(1);
      const baseViewport = page.getViewport({ scale: 1 });

      if (
        !Number.isFinite(baseViewport.width) ||
        !Number.isFinite(baseViewport.height) ||
        baseViewport.width <= 0 ||
        baseViewport.height <= 0
      ) {
        throw new Error('PDF 首页尺寸无效，无法生成封面');
      }

      const scale = Math.min(
        MAX_COVER_WIDTH / baseViewport.width,
        MAX_COVER_HEIGHT / baseViewport.height,
        MAX_RENDER_SCALE,
      );
      const viewport = page.getViewport({ scale: Math.max(scale, 0.1) });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(viewport.width));
      canvas.height = Math.max(1, Math.round(viewport.height));
      await page.render({ canvas, viewport }).promise;

      const webp = await canvasToBlob(canvas, 'image/webp', 0.86);
      const blob = webp ?? (await canvasToBlob(canvas, 'image/png'));

      if (!blob) {
        throw new Error('浏览器无法导出 PDF 首页图片');
      }

      const extension = blob.type === 'image/webp' ? 'webp' : 'png';
      return new File([blob], buildPdfFirstPageCoverName(pdfName, extension), {
        type: extension === 'webp' ? 'image/webp' : 'image/png',
      });
    } finally {
      page?.cleanup();
      await loadingTask.destroy();
    }
  } catch (error) {
    if (error instanceof Error && error.name === 'PasswordException') {
      throw new Error('PDF 已加密，无法自动生成首页封面');
    }

    if (error instanceof Error && error.name === 'InvalidPDFException') {
      throw new Error('PDF 文件结构无效，无法读取首页');
    }

    throw error;
  }
}
