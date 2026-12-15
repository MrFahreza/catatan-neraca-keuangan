(() => {
  const PDFJS_BASE = "https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/";
  const DATE_RE = /^\d{2}\/\d{2}\/\d{4}$/;
  const ROW_TOLERANCE = 5;

  function parseAmount(text) {
    const t = text.replace(/\s/g, "");
    const n = Number(t.replace(/\D/g, ""));
    return { value: t.startsWith("-") ? -n : n, rupiah: t.includes("Rp") };
  }

  function linesOf(items) {
    const byY = [];
    [...items].sort((a, b) => b.y - a.y || a.x - b.x).forEach((it) => {
      const last = byY[byY.length - 1];
      if (last && Math.abs(last.y - it.y) <= 2) last.items.push(it);
      else byY.push({ y: it.y, items: [it] });
    });
    return byY.map((l) => l.items.sort((a, b) => a.x - b.x).map((i) => i.str.trim()).join(" ").trim()).filter(Boolean);
  }

  function parsePages(pages) {
    const rows = [];
    let cols = null;
    let owner = "";
    let period = "";

    pages.forEach((raw, pageIdx) => {
      const items = raw.filter((i) => i.str.trim());
      const find = (s) => items.find((i) => i.str.trim() === s);
      const hTrans = find("Transaksi"), hId = find("ID transaksi"), hMethod = find("Metode pembayaran"), hAmt = find("Jumlah"), hDate = find("Tanggal");
      if (hTrans && hId && hMethod && hAmt && hDate) cols = { trans: hTrans.x - 5, id: hId.x - 5, method: hMethod.x - 5, amt: hAmt.x - 20, headY: hDate.y };
      if (!cols) return;

      if (pageIdx === 0) {
        const per = items.find((i) => i.str.includes("November") || /\d{4}\s*-\s*\d+ /.test(i.str));
        if (per) period = per.str.replace(/^:\s*/, "").trim();
        const left = items.filter((i) => i.x < cols.trans && i.y < 790 && i.y > cols.headY + 20).sort((a, b) => b.y - a.y);
        if (left.length) owner = left[0].str.trim();
      }

      const body = items.filter((i) => i.y < cols.headY - 3);
      const anchors = body.filter((i) => i.x < cols.trans && DATE_RE.test(i.str.trim())).sort((a, b) => b.y - a.y);
      anchors.forEach((a, k) => {
        const top = a.y + ROW_TOLERANCE;
        const bottom = anchors[k + 1] ? anchors[k + 1].y + ROW_TOLERANCE : -Infinity;
        const inRow = body.filter((i) => i.y <= top && i.y > bottom);
        const col = (lo, hi) => linesOf(inRow.filter((i) => i.x >= lo && i.x < hi));
        const dateLines = col(-Infinity, cols.trans);
        const desc = col(cols.trans, cols.id).join(" ");
        const id = col(cols.id, cols.method).join("");
        const methods = col(cols.method, cols.amt);
        const amtLine = col(cols.amt, Infinity)[0];
        if (!amtLine) return;
        const [dd, mm, yyyy] = dateLines[0].split("/");
        const amt = parseAmount(amtLine);
        rows.push({ date: `${yyyy}-${mm}-${dd}`, time: dateLines[1] || "", desc, id, methods, amount: amt.value, rupiah: amt.rupiah });
      });
    });
    return { rows, owner, period };
  }

  const nameTokens = (s) => s.toLowerCase().split(/\s+/).filter((t) => t.length >= 3);

  function classify(row, owner) {
    if (!row.rupiah) return { kind: "skip", reason: "coins" };
    const d = row.desc.toLowerCase();
    if (/top\s*up/.test(d)) return { kind: "review", type: row.amount < 0 ? "expense" : "income", flag: "Isi saldo dari rekening sendiri, bukan pemasukan" };
    const tokens = nameTokens(owner);
    if (tokens.length && /^(ditransfer ke|diterima dari)\b/.test(d) && tokens.every((t) => d.includes(t))) {
      return { kind: "review", type: row.amount < 0 ? "expense" : "income", flag: "Kemungkinan transfer antar rekening sendiri" };
    }
    const type = row.amount < 0 ? "expense" : "income";
    const flag = row.methods.some((m) => /coins/i.test(m)) ? "Dibayar sebagian/seluruhnya dengan GoPay Coins" : "";
    return { kind: "ok", type, flag };
  }

  const CATEGORY_HINTS = [
    ["Transport", /grab|gojek|transjakarta|stasiun|kai\b|spbu|tip ke driver|parkir|tol\b|ojek|kereta|krl/],
    ["Hiburan", /youtube|netflix|spotify|bioskop|cinema|game|steam/],
    ["Belanja", /alfamart|indomaret|mart\b|oye|kelontong|pasarina|ranch market|toko|swalayan|dr vpr|tokopedia|shopee/],
    ["Kesehatan", /apotek|klinik|rumah sakit|dokter|medis|farma|kimia farma|guardian/],
    ["Makan", /kantin|nasi|warung|bakso|cilok|soto|ayam|chicken|es |cuankie|gado|martabak|jajanan|kue|fore\b|lawson|kopi|ngopi|coffee|easyeat|resto|sate|mie|bubur|pizza|kausa|sari sari|cafe|yakult|aceh/],
  ];

  function guessCategory(desc, available) {
    const d = desc.toLowerCase();
    const hit = CATEGORY_HINTS.find(([, re]) => re.test(d));
    const pick = (n) => available.find((a) => a.toLowerCase() === n.toLowerCase());
    return (hit && pick(hit[0])) || pick("Lainnya") || available[0] || "Lainnya";
  }

  function loadScript(src) {
    return new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = src;
      s.onload = resolve;
      s.onerror = () => reject(new Error("Gagal memuat pembaca PDF. Periksa koneksi internet."));
      document.head.appendChild(s);
    });
  }

  let pdfjsReady = null;
  function loadPdfjs() {
    if (!pdfjsReady) {
      pdfjsReady = (async () => {
        await loadScript(`${PDFJS_BASE}pdf.min.js`);
        const code = await (await fetch(`${PDFJS_BASE}pdf.worker.min.js`)).text();
        window.pdfjsLib.GlobalWorkerOptions.workerSrc = URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
        return window.pdfjsLib;
      })().catch((e) => { pdfjsReady = null; throw e; });
    }
    return pdfjsReady;
  }

  async function readPages(pdfjs, data) {
    const doc = await pdfjs.getDocument({ data }).promise;
    const pages = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const tc = await (await doc.getPage(n)).getTextContent();
      pages.push(tc.items.map((i) => ({ str: i.str, x: i.transform[4], y: i.transform[5] })));
    }
    return pages;
  }

  async function parseFile(file) {
    const pdfjs = await loadPdfjs();
    const pages = await readPages(pdfjs, new Uint8Array(await file.arrayBuffer()));
    const out = parsePages(pages);
    if (!out.rows.length) throw new Error("Tidak ada transaksi yang terbaca. Pastikan ini PDF e-statement GoPay.");
    return out;
  }

  const api = { parsePages, classify, guessCategory, parseFile };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else window.GoPay = api;
})();
