/** Each element is one A4 page (794×1123 CSS px). Libraries load on first use. */
export async function makePdf(pages: HTMLElement[], fileName: string): Promise<File> {
  const [{ toJpeg }, { jsPDF }] = await Promise.all([import('html-to-image'), import('jspdf')]);
  await document.fonts.ready;
  const options = { pixelRatio: 2, quality: 0.92, backgroundColor: '#ffffff', width: 794, height: 1123 };
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  for (const [i, page] of pages.entries()) {
    // Safari may omit fonts on the first pass, so the first page is rendered twice.
    if (i === 0) await toJpeg(page, options);
    const image = await toJpeg(page, options);
    if (i > 0) pdf.addPage();
    pdf.addImage(image, 'JPEG', 0, 0, 210, 297);
  }
  return new File([pdf.output('blob')], fileName, { type: 'application/pdf' });
}

export const canShareFile = (file: File) =>
  typeof navigator.share === 'function' && Boolean(navigator.canShare?.({ files: [file] }));

export function downloadFile(file: File): void {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export const whatsAppUrl = (phone: string | null, text: string) =>
  `https://wa.me/${(phone ?? '').replace(/\D/g, '')}?text=${encodeURIComponent(text)}`;
