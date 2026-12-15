(() => {
  const CFG = window.APP_CONFIG;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];

  const configured = CFG && !CFG.SUPABASE_URL.includes("GANTI") && !CFG.SUPABASE_ANON_KEY.includes("GANTI");
  const sb = configured ? window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY) : null;

  const MONTHS = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
  const MIN_YM = "2026-11";
  const EXP_CATS = ["Makan", "Transport", "Belanja", "Kesehatan", "Hiburan", "Pendidikan", "Lainnya"];
  const CATEGORIES = ["Bonus", "Uang Dinas", "THR", "Pemberian", "Lainnya"];

  const pad = (n) => String(n).padStart(2, "0");
  const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const curYM = () => todayStr().slice(0, 7);
  const addMonths = (ym, n) => { const [y, m] = ym.split("-").map(Number); const d = new Date(y, m - 1 + n, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
  const daysIn = (ym) => { const [y, m] = ym.split("-").map(Number); return new Date(y, m, 0).getDate(); };
  const dueDateFor = (ym, day) => `${ym}-${pad(Math.min(day, daysIn(ym)))}`;
  const monthLabel = (ym) => { const [y, m] = ym.split("-").map(Number); return `${MONTHS[m - 1]} ${y}`; };
  const shortMonth = (i) => MONTHS[i].slice(0, 3);
  const dateLabel = (s) => { if (!s) return "-"; const [y, m, d] = s.split("-").map(Number); return `${d} ${MONTHS[m - 1].slice(0, 3)} ${y}`; };
  const rp = (n) => (n < 0 ? "-" : "") + "Rp " + Math.abs(Math.round(n || 0)).toLocaleString("id-ID");
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const sum = (arr, f) => arr.reduce((a, x) => a + (f(x) || 0), 0);

  const S = {
    tab: "dashboard",
    mode: "month",
    ym: curYM() < MIN_YM ? MIN_YM : curYM(),
    year: Number(curYM().slice(0, 4)),
    salary: [],
    receipts: [],
    recurring: [],
    recPayments: [],
    expenses: [],
    categories: [],
    loans: [],
    repayments: [],
    plAccounts: [],
    plCharges: [],
    plPayments: [],
    kw: "hutang",
    incomes: [],
    debts: [],
    inst: [],
  };

  const receiptFor = (periodId, ym) => S.receipts.find((r) => r.period_id === periodId && r.month.slice(0, 7) === ym);
  const payFor = (expId, ym) => S.recPayments.find((p) => p.expense_id === expId && p.month.slice(0, 7) === ym);
  const plPayFor = (accId, ym) => S.plPayments.find((p) => p.account_id === accId && p.month.slice(0, 7) === ym);
  const plChargesFor = (accId, ym) => S.plCharges.filter((c) => c.account_id === accId && c.bill_month.slice(0, 7) === ym);
  const recActive = (e, ym) => e.start_month.slice(0, 7) <= ym && (!e.end_month || e.end_month.slice(0, 7) >= ym);

  function billItems(ym) {
    const debts = debtById();
    const counts = {};
    S.inst.forEach((i) => { counts[i.debt_id] = (counts[i.debt_id] || 0) + 1; });
    const inst = S.inst.filter((i) => i.due_date.startsWith(ym)).map((i) => {
      const d = debts[i.debt_id] || {};
      return { kind: "inst", id: i.id, name: `${d.creditor || "-"}${d.title ? ` · ${d.title}` : ""}`, group: d.creditor || "-", sub: `Cicilan ${i.seq}/${counts[i.debt_id]}`, due_date: i.due_date, amount: i.amount, paid_on: i.paid_on, paid_amount: i.paid_on ? i.amount : 0 };
    });
    const rec = S.recurring.filter((e) => recActive(e, ym)).map((e) => {
      const p = payFor(e.id, ym);
      return { kind: "rec", id: e.id, ym, name: e.name, group: e.name, sub: "Rutin bulanan", due_date: dueDateFor(ym, e.due_day), amount: p ? p.amount : e.amount, paid_on: p ? p.paid_on : null, paid_amount: p && p.paid_on ? p.amount : 0 };
    });
    const pl = S.plAccounts.map((a) => {
      const ch = plChargesFor(a.id, ym);
      const total = sum(ch, (c) => c.amount);
      if (!total) return null;
      const pay = plPayFor(a.id, ym);
      const settled = pay && pay.paid_on;
      const full = settled && pay.amount >= total;
      const extra = settled && !full ? ` · tambahan ${rp(total - pay.amount)} setelah dibayar` : "";
      return { kind: "pl", id: a.id, ym, name: a.name, group: a.name, sub: `Pay Later · ${ch.length} transaksi${extra}`, due_date: dueDateFor(ym, a.due_day), amount: total, paid_on: full ? pay.paid_on : null, paid_amount: settled ? Math.min(pay.amount, total) : 0 };
    }).filter(Boolean);
    return [...inst, ...rec, ...pl];
  }

  const debtById = () => Object.fromEntries(S.debts.map((d) => [d.id, d]));
  const isLate = (i) => !i.paid_on && i.due_date < todayStr();

  function repayItems(ym) {
    const loans = Object.fromEntries(S.loans.map((l) => [l.id, l]));
    return S.repayments.filter((x) => x.received_on && x.received_on.startsWith(ym) && loans[x.loan_id]).map((x) => ({ r: x, loan: loans[x.loan_id] }));
  }

  function monthSummary(ym) {
    const periods = S.salary.filter((p) => p.start_month.slice(0, 7) <= ym && p.end_month.slice(0, 7) >= ym);
    const salary = sum(periods, (p) => p.amount);
    const salaryReceived = sum(periods, (p) => (receiptFor(p.id, ym) || {}).amount);
    const other = sum(S.incomes.filter((i) => i.received_on.startsWith(ym)), (i) => i.amount);
    const bills = billItems(ym);
    const bill = sum(bills, (i) => i.amount);
    const paid = sum(bills, (i) => i.paid_amount);
    const exps = S.expenses.filter((e) => e.spent_on.startsWith(ym));
    const spent = sum(exps, (e) => e.amount);
    const lents = S.loans.filter((l) => l.lent_on.startsWith(ym));
    const lent = sum(lents, (l) => l.principal);
    const repays = repayItems(ym);
    const repay = sum(repays, (x) => x.r.amount);
    const repayReceived = sum(repays.filter((x) => x.r.received_on), (x) => x.r.amount);
    const income = salary + other + repay;
    const incomeReceived = salaryReceived + other + repayReceived;
    return {
      ym, idx: Number(ym.slice(5)) - 1, periods, salary, salaryReceived, other, income, incomeReceived, repays, repay, repayReceived, lents, lent,
      pending: income - incomeReceived, bills, bill, paid, unpaid: bill - paid, exps, spent, outflow: bill + spent + lent,
      net: income - bill - spent - lent, cash: incomeReceived - paid - spent - lent,
    };
  }

  function yearSummary(y) {
    const months = Array.from({ length: 12 }, (_, i) => `${y}-${pad(i + 1)}`).filter((ym) => ym >= MIN_YM).map(monthSummary);
    const t = { income: 0, incomeReceived: 0, salary: 0, other: 0, bill: 0, paid: 0, unpaid: 0, spent: 0, outflow: 0, lent: 0, repay: 0, repayReceived: 0 };
    months.forEach((m) => { for (const k in t) t[k] += m[k]; });
    t.pending = t.income - t.incomeReceived;
    t.net = t.income - t.bill - t.spent - t.lent;
    t.cash = t.incomeReceived - t.paid - t.spent - t.lent;
    return { months, total: t };
  }

  function balanceNow() {
    const months = [
      curYM(),
      ...S.inst.map((i) => i.due_date), ...S.receipts.map((r) => r.month), ...S.incomes.map((i) => i.received_on),
      ...S.expenses.map((e) => e.spent_on), ...S.loans.map((l) => l.lent_on), ...S.repayments.map((x) => x.received_on).filter(Boolean), ...S.plCharges.map((c) => c.bill_month), ...S.recPayments.map((p) => p.month),
    ].map((d) => d.slice(0, 7));
    const end = months.reduce((a, b) => (a > b ? a : b));
    const t = { received: 0, billsPaid: 0, spent: 0, lent: 0 };
    for (let ym = MIN_YM; ym <= end; ym = addMonths(ym, 1)) {
      const m = monthSummary(ym);
      t.received += m.incomeReceived;
      t.billsPaid += m.paid;
      t.spent += m.spent;
      t.lent += m.lent;
    }
    t.balance = t.received - t.billsPaid - t.spent - t.lent;
    return t;
  }

  function balanceStrip() {
    const b = balanceNow();
    return `<div class="balance-strip">
      <div class="bs-main"><small>Sisa saldo saat ini</small><div class="serif big ${b.balance < 0 ? "out" : ""}">${rp(b.balance)}</div><div class="muted">Akumulasi sejak ${monthLabel(MIN_YM)} · hanya yang sudah diterima dan sudah dibayar</div></div>
      <div class="bs-parts">
        <div><small>Pemasukan diterima</small><b class="in">${rp(b.received)}</b></div>
        <span class="op">−</span>
        <div><small>Tagihan dibayar</small><b class="out">${rp(b.billsPaid)}</b></div>
        <span class="op">−</span>
        <div><small>Pengeluaran lain</small><b class="out">${rp(b.spent)}</b></div>
        <span class="op">−</span>
        <div><small>Pinjaman diberikan</small><b class="out">${rp(b.lent)}</b></div>
      </div>
    </div>`;
  }

  function planStats(debtId) {
    const list = S.inst.filter((i) => i.debt_id === debtId).sort((a, b) => a.seq - b.seq);
    const paidN = list.filter((i) => i.paid_on).length;
    return {
      list,
      count: list.length,
      paidN,
      total: sum(list, (i) => i.amount),
      paid: sum(list.filter((i) => i.paid_on), (i) => i.amount),
      done: list.length > 0 && paidN === list.length,
    };
  }

  let toastTimer;
  function toast(msg, isErr = false) {
    const t = $("#toast");
    t.textContent = msg;
    t.className = "toast show" + (isErr ? " err" : "");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (t.className = "toast"), 2600);
  }

  async function run(promise, okMsg) {
    const { data, error } = await promise;
    if (error) {
      const stale = /deleted_at|does not exist|schema cache/i.test(error.message || "");
      toast(stale ? "Database belum diperbarui. Jalankan ulang supabase/schema.sql" : error.message || "Terjadi kesalahan", true);
      throw error;
    }
    if (okMsg) toast(okMsg);
    return data;
  }

  async function loadAll() {
    const live = (t) => sb.from(t).select("*").is("deleted_at", null);
    const [salary, receipts, incomes, expenses, debts, inst, recurring, recPayments, plAccounts, plCharges, plPayments, categories, loans, repayments] = await Promise.all([
      run(live("salary_periods").order("start_month")),
      run(live("salary_receipts")),
      run(live("incomes").order("received_on", { ascending: false })),
      run(live("expenses").order("spent_on", { ascending: false })),
      run(live("debts").order("created_at")),
      run(live("installments").order("due_date")),
      run(live("recurring_expenses")),
      run(live("recurring_payments")),
      run(live("paylater_accounts").order("created_at")),
      run(live("paylater_charges")),
      run(live("paylater_payments")),
      run(live("categories").order("name")),
      run(live("loans_given").order("lent_on")),
      run(live("loan_repayments").order("due_date")),
    ]);
    Object.assign(S, { salary, receipts, incomes, expenses, debts, inst, recurring, recPayments, plAccounts, plCharges, plPayments, categories, loans, repayments });
  }

  async function refresh() { await loadAll(); render(); }

  const modal = $("#modal");
  let modalSubmit = null;

  const catList = (type) => S.categories.filter((c) => c.type === type).sort((a, b) => (a.name === "Lainnya") - (b.name === "Lainnya") || a.name.localeCompare(b.name));
  function catOptions(type, selected) {
    const names = catList(type).map((c) => c.name);
    const base = names.length ? names : type === "income" ? CATEGORIES : EXP_CATS;
    const all = selected && !base.includes(selected) ? [...base, selected] : base;
    return all.map((n) => `<option ${n === selected ? "selected" : ""}>${esc(n)}</option>`).join("");
  }

  function uniqueNames(list) {
    const seen = new Map();
    list.forEach((n) => { const k = n.trim().toLowerCase(); if (!seen.has(k)) seen.set(k, n.trim()); });
    return [...seen.values()].sort((x, y) => x.localeCompare(y));
  }

  const PERSON = {
    creditor: { label: "Pemberi hutang", ph: "mis. Kredit Pintar", names: () => uniqueNames(S.debts.map((d) => d.creditor)) },
    borrower: { label: "Peminjam", ph: "mis. Budi", names: () => uniqueNames(S.loans.map((l) => l.borrower)) },
  };

  function personField(kind, selected = "") {
    const cfg = PERSON[kind];
    const names = cfg.names();
    if (!names.length) return `<label class="field"><span>${cfg.label}</span><input name="${kind}_new" required placeholder="${cfg.ph}"></label>`;
    const current = names.find((n) => n.toLowerCase() === selected.trim().toLowerCase());
    return `<label class="field"><span>${cfg.label}</span><select name="${kind}_sel" required data-person>
        <option value="" disabled ${current ? "" : "selected"}>Pilih ${cfg.label.toLowerCase()}…</option>
        ${names.map((n) => `<option value="${esc(n)}" ${n === current ? "selected" : ""}>${esc(n)}</option>`).join("")}
        <option value="__new__">＋ ${cfg.label} baru…</option>
      </select></label>
      <label class="field" data-new-person hidden><span>Nama ${cfg.label.toLowerCase()} baru</span><input name="${kind}_new" placeholder="${cfg.ph}"></label>`;
  }

  function resolvePerson(kind, f) {
    const sel = f[`${kind}_sel`];
    const picked = sel && sel !== "__new__" ? sel : (f[`${kind}_new`] || "").trim();
    if (!picked) { toast(`Isi nama ${PERSON[kind].label.toLowerCase()}`, true); throw new Error("person"); }
    return PERSON[kind].names().find((n) => n.toLowerCase() === picked.toLowerCase()) || picked;
  }

  const creditorField = (selected = "") => personField("creditor", selected);
  const resolveCreditor = (f) => resolvePerson("creditor", f);

  function dayOptions(ym, selected) {
    const n = ym ? daysIn(ym) : 31;
    const sel = Number(selected) || 0;
    const blank = !sel || (sel > n && sel >= 31);
    const extra = sel > n && sel < 31 ? `<option value="${sel}" selected>${sel} (bergeser di bulan pendek)</option>` : "";
    const days = Array.from({ length: n }, (_, i) => `<option value="${i + 1}" ${i + 1 === sel ? "selected" : ""}>${i + 1}</option>`).join("");
    return `<option value="" ${blank ? "selected" : ""}>Akhir bulan</option>${days}${extra}`;
  }

  const daySelect = (name, ym, selected, monthField) => `<select name="${name}" ${monthField ? `data-month-field="${monthField}"` : ""}>${dayOptions(ym, selected)}</select>`;
  const dayValue = (v) => (v ? Number(v) : 31);

  const toIdDate = (v) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || ""); return m ? `${m[3]}/${m[2]}/${m[1]}` : ""; };
  function fromIdDate(t) {
    const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(t);
    if (!m) return "";
    const d = Number(m[1]), mo = Number(m[2]), y = Number(m[3]);
    if (mo < 1 || mo > 12 || y < 2000 || y > 2100 || d < 1 || d > daysIn(`${y}-${pad(mo)}`)) return "";
    return `${y}-${pad(mo)}-${pad(d)}`;
  }

  function enhanceDate(input) {
    const original = input.value;
    input.type = "hidden";
    input.dataset.dp = "1";
    input.dataset.req = input.required ? "1" : "0";
    const wrap = document.createElement("div");
    wrap.className = "dp-date";
    wrap.innerHTML = `<input type="text" class="dp-text" inputmode="numeric" maxlength="10" placeholder="hh/bb/tttt" autocomplete="off"><button type="button" class="dp-cal" tabindex="-1" aria-label="Pilih dari kalender"><svg viewBox="0 0 24 24"><path d="M4 7h16v13H4zM4 11h16M8 3v4M16 3v4"/></svg></button><input type="date" class="dp-native" tabindex="-1" aria-hidden="true">`;
    input.after(wrap);
    const text = $(".dp-text", wrap);
    const native = $(".dp-native", wrap);
    const fire = () => input.dispatchEvent(new Event("change", { bubbles: true }));
    const set = (iso) => { input.value = iso || ""; text.value = toIdDate(iso); native.value = iso || ""; text.classList.remove("bad"); };
    text.addEventListener("input", () => {
      const d = text.value.replace(/\D/g, "").slice(0, 8);
      const out = d.length > 4 ? `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}` : d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d;
      text.value = out;
      const iso = fromIdDate(out);
      input.value = iso;
      native.value = iso;
      text.classList.toggle("bad", out.length === 10 && !iso);
      if (iso || !out) fire();
    });
    $(".dp-cal", wrap).addEventListener("click", () => {
      native.value = input.value;
      if (native.showPicker) native.showPicker(); else native.focus();
    });
    native.addEventListener("change", () => { set(native.value); fire(); });
    input._dp = { set };
    set(original);
  }

  function enhanceMonth(input) {
    const required = input.required;
    const original = input.value;
    input.type = "hidden";
    input.dataset.dp = "1";
    input.dataset.req = required ? "1" : "0";
    const nowY = new Date().getFullYear();
    const wrap = document.createElement("div");
    wrap.className = "dp-month";
    wrap.innerHTML = `<select class="dp-m">${required ? "" : `<option value="">—</option>`}${MONTHS.map((n, i) => `<option value="${pad(i + 1)}">${n}</option>`).join("")}</select><select class="dp-y"></select>`;
    input.after(wrap);
    const mSel = $(".dp-m", wrap);
    const ySel = $(".dp-y", wrap);
    const fillYears = (y) => {
      const from = Math.min(nowY - 1, y || nowY);
      const to = Math.max(nowY + 10, y || nowY);
      ySel.innerHTML = (required ? "" : `<option value="">—</option>`) + Array.from({ length: to - from + 1 }, (_, i) => `<option value="${from + i}">${from + i}</option>`).join("");
    };
    const read = () => (mSel.value && ySel.value ? `${ySel.value}-${mSel.value}` : "");
    const set = (v) => {
      const m = /^(\d{4})-(\d{2})/.exec(v || "");
      fillYears(m ? Number(m[1]) : null);
      mSel.value = m ? m[2] : required ? pad(new Date().getMonth() + 1) : "";
      ySel.value = m ? m[1] : required ? String(nowY) : "";
      input.value = read();
    };
    [mSel, ySel].forEach((sel) => sel.addEventListener("change", () => {
      if (mSel.value && !ySel.value) ySel.value = String(nowY);
      if (ySel.value && !mSel.value) mSel.value = "01";
      input.value = read();
      input.dispatchEvent(new Event("change", { bubbles: true }));
    }));
    input._dp = { set };
    set(original);
  }

  function enhancePickers(root) {
    $$('input[type="date"]', root).forEach(enhanceDate);
    $$('input[type="month"]', root).forEach(enhanceMonth);
  }

  function openModal(title, body, onSubmit, submitLabel = "Simpan") {
    $("#modal-title").textContent = title;
    $("#modal-body").innerHTML = body;
    $("#modal-submit").textContent = submitLabel;
    $("#modal-submit").hidden = !onSubmit;
    modalSubmit = onSubmit;
    enhancePickers(modal);
    $$("[data-money]", modal).forEach((el) => {
      const fmt = () => { const d = el.value.replace(/\D/g, ""); el.value = d ? Number(d).toLocaleString("id-ID") : ""; };
      el.addEventListener("input", fmt);
      fmt();
    });
    $$("select[data-month-field]", modal).forEach((sel) => {
      const monthInput = $(`[name="${sel.dataset.monthField}"]`, modal);
      if (monthInput) monthInput.addEventListener("change", () => { if (monthInput.value) sel.innerHTML = dayOptions(monthInput.value, sel.value); });
    });
    $$("select[data-person]", modal).forEach((sel) => {
      const box = $("[data-new-person]", modal);
      const input = $("input", box);
      sel.addEventListener("change", () => {
        const isNew = sel.value === "__new__";
        box.hidden = !isNew;
        input.required = isNew;
        if (isNew) input.focus();
      });
    });
    if (!modal.open) modal.showModal();
    const first = $('input:not([type="hidden"]), select', modal);
    if (first) first.focus();
  }

  const closeModal = () => modal.close();
  modal.addEventListener("close", () => { modal.classList.remove("wide"); $("#modal-body").onchange = null; $("#modal-body").oninput = null; });
  $("#modal-close").addEventListener("click", closeModal);
  $("#modal-cancel").addEventListener("click", closeModal);
  $("#modal-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (!modalSubmit) return;
    const missing = $$('input[data-dp="1"][data-req="1"]', modal).find((i) => !i.value);
    if (missing) {
      toast("Isi tanggal dengan format hari/bulan/tahun yang valid, mis. 25/12/2026", true);
      const t = $(".dp-text", missing.parentElement);
      if (t) t.focus();
      return;
    }
    const btn = $("#modal-submit");
    btn.disabled = true;
    try {
      const out = await modalSubmit(Object.fromEntries(new FormData(e.target)));
      if (out !== "keep") closeModal();
    } catch (_) {
      /* error already toasted */
    } finally {
      btn.disabled = false;
    }
  });

  const money = (v) => Number(String(v || "").replace(/\D/g, "")) || 0;

  function eyebrow() {
    if (S.tab === "master") return "Pengaturan";
    if (S.tab === "kewajiban") return S.kw === "paylater" ? monthLabel(S.ym) : "Seluruh periode";
    if (S.tab === "dashboard" && S.mode === "year") return `Tahun ${S.year}`;
    return monthLabel(S.ym);
  }

  function periodBar(kind) {
    if (kind === "year") {
      return `<div class="period"><button data-act="prev" aria-label="Sebelumnya" ${S.year <= Number(MIN_YM.slice(0, 4)) ? "disabled" : ""}>‹</button><span class="label">${S.year}</span><button data-act="next" aria-label="Berikutnya">›</button></div>`;
    }
    return `<div class="period"><button data-act="prev" aria-label="Sebelumnya" ${S.ym <= MIN_YM ? "disabled" : ""}>‹</button><span class="label">${monthLabel(S.ym)}</span><button data-act="next" aria-label="Berikutnya">›</button></div>`;
  }

  const checkBtn = (i) => `<button class="check ${i.paid_on ? "on" : ""}" data-act="toggle" data-kind="${i.kind || "inst"}" data-id="${i.id}" data-ym="${i.ym || ""}" aria-label="${i.paid_on ? "Tandai belum dibayar" : "Tandai sudah dibayar"}"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></button>`;

  function statusPill(i) {
    if (i.paid_on) return `<span class="pill in">Lunas ${dateLabel(i.paid_on)}</span>`;
    if (isLate(i)) return `<span class="pill out">Terlambat</span>`;
    return `<span class="pill warn">Belum dibayar</span>`;
  }

  function billRow(i, withEdit = true) {
    return `<div class="item ${i.paid_on ? "done" : ""}">
      ${checkBtn(i)}
      <div class="grow">
        <div class="t">${esc(i.name)}</div>
        <div class="d">${i.sub} · jatuh tempo ${dateLabel(i.due_date)}${i.paid_on ? ` · dibayar ${dateLabel(i.paid_on)}` : ""}</div>
      </div>
      ${i.paid_on ? "" : isLate(i) ? `<span class="pill out">Terlambat</span>` : ""}
      <div class="amt">${rp(i.amount)}</div>
      ${withEdit ? `<button class="icon-btn" data-act="${{ rec: "edit-rec", pl: "open-pl" }[i.kind] || "edit-inst"}" data-id="${i.id}" data-ym="${i.ym || ""}" aria-label="Ubah">⋯</button>` : ""}
    </div>`;
  }

  function chartHtml(months, selIndex) {
    const max = Math.max(1, ...months.map((m) => Math.max(m.income, m.outflow)));
    return `<div class="chart">${months.map((m) => `
      <div class="col ${m.idx === selIndex ? "sel" : ""}" title="${MONTHS[m.idx]}: pemasukan ${rp(m.income)} · keluar ${rp(m.outflow)}">
        <div class="bars">
          <div class="bar i" style="height:${(m.income / max) * 100}%"><i style="height:${m.income ? (m.incomeReceived / m.income) * 100 : 0}%"></i></div>
          <div class="bar o" style="height:${(m.outflow / max) * 100}%"></div>
        </div>
        <div class="m">${shortMonth(m.idx)}</div>
      </div>`).join("")}</div>
      <div class="legend"><span><i class="dot in"></i> Pemasukan (pucat = belum diterima)</span><span><i class="dot out"></i> Tagihan &amp; pengeluaran</span></div>`;
  }

  function statCards(t, labels = {}) {
    return `<div class="grid cols4">
      <div class="card stat"><div class="k"><i class="dot in"></i>Pemasukan diterima</div><div class="v">${rp(t.incomeReceived)}</div><div class="s">Prediksi ${rp(t.income)}</div></div>
      <div class="card stat"><div class="k"><i class="dot gold"></i>Total tagihan</div><div class="v">${rp(t.bill)}</div><div class="s">${labels.billNote || ""}</div></div>
      <div class="card stat"><div class="k"><i class="dot in"></i>Sudah dibayar</div><div class="v in">${rp(t.paid)}</div><div class="s">Kas tersisa ${rp(t.cash)}</div></div>
      <div class="card stat"><div class="k"><i class="dot out"></i>Belum dibayar</div><div class="v out">${rp(t.unpaid)}</div><div class="s">${labels.unpaidNote || ""}</div></div>
    </div>`;
  }

  function heroHtml(t, title) {
    const pct = t.bill ? Math.round((t.paid / t.bill) * 100) : 0;
    const C = 2 * Math.PI * 52;
    return `<div class="hero">
      <div>
        <small>${title}</small>
        <div class="big ${t.cash < 0 ? "neg" : ""}">${rp(t.cash)}</div>
        <div class="sub">Realisasi: pemasukan diterima dikurangi tagihan terbayar dan pengeluaran</div>
        <div class="hero-sub">
          <span><small>Prediksi neraca</small><b class="${t.net < 0 ? "neg" : ""}">${rp(t.net)}</b></span>
          <span><small>Belum diterima</small><b>${rp(t.pending)}</b></span>
          <span><small>Belum dibayar</small><b>${rp(t.unpaid)}</b></span>
          <span><small>Pengeluaran lain</small><b>${rp(t.spent)}</b></span>
          <span><small>Pinjaman diberikan</small><b>${rp(t.lent)}</b></span>
        </div>
      </div>
      <div class="ring" title="${rp(t.paid)} dari ${rp(t.bill)} tagihan sudah dibayar">
        <svg viewBox="0 0 124 124"><circle class="bg" cx="62" cy="62" r="52"/><circle class="fg" cx="62" cy="62" r="52" stroke-dasharray="${(C * pct) / 100} ${C}"/></svg>
        <div class="txt"><b>${pct}%</b><span>terbayar</span></div>
      </div>
    </div>`;
  }

  function salaryCheck(p, ym, r) {
    return `<button class="check ${r ? "on" : ""}" data-act="toggle-salary" data-id="${p.id}" data-ym="${ym}" aria-label="${r ? "Tandai belum diterima" : "Tandai sudah diterima"}"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></button>`;
  }

  function salaryRow(p, ym) {
    const r = receiptFor(p.id, ym);
    return `<div class="item">
      ${salaryCheck(p, ym, r)}
      <div class="grow"><div class="t">${esc(p.label)}</div><div class="d">${r ? `Diterima ${dateLabel(r.received_on)}` : `Biasanya masuk akhir bulan (${dateLabel(`${ym}-${pad(daysIn(ym))}`)})`}</div></div>
      ${r ? "" : `<span class="pill warn">Menunggu</span>`}
      <div class="amt ${r ? "in" : "muted"}">${rp(r ? r.amount : p.amount)}</div>
      ${r ? `<button class="icon-btn" data-act="edit-receipt" data-id="${r.id}" aria-label="Ubah">⋯</button>` : ""}
    </div>`;
  }

  function viewDashboard() {
    const outstanding = sum(S.inst.filter((i) => !i.paid_on), (i) => i.amount);
    const activePlans = S.debts.filter((d) => !planStats(d.id).done).length;
    const ys = yearSummary(S.mode === "year" ? S.year : Number(S.ym.slice(0, 4)));
    const selIdx = S.mode === "year" ? -1 : Number(S.ym.slice(5)) - 1;

    const head = `<div class="page-head"><div class="ph"><small class="eyebrow">${eyebrow()}</small><h2>Dashboard</h2></div><div class="controls">
      <div class="seg"><button data-act="mode" data-v="month" class="${S.mode === "month" ? "active" : ""}">Bulan</button><button data-act="mode" data-v="year" class="${S.mode === "year" ? "active" : ""}">Tahun</button></div>
      ${periodBar(S.mode === "year" ? "year" : "month")}
    </div></div>`;

    const strip = balanceStrip();
    if (S.mode === "month") {
      const m = monthSummary(S.ym);
      const bills = [...m.bills].sort((a, b) => a.due_date.localeCompare(b.due_date));
      const unpaidN = bills.filter((b) => !b.paid_on).length;
      const pivCard = m.repays.length || m.lents.length ? `<div class="card"><h3>Piutang bulan ini</h3>${m.repays.length ? `<div class="list">${m.repays.map((x) => repayRow(x, false)).join("")}</div>` : ""}${m.lents.length ? `<div class="list">${m.lents.map((l) => lentRow(l)).join("")}</div>` : ""}</div>` : "";
      const expCard = `<div class="card"><h3>Pengeluaran lain</h3>${m.exps.length ? `<div class="list">${[...m.exps].sort((a, b) => b.spent_on.localeCompare(a.spent_on)).slice(0, 5).map((e) => expRow(e, false)).join("")}</div>
        <div class="balance"><span class="muted">${m.exps.length} transaksi</span><span class="serif out" style="font-size:18px">${rp(m.spent)}</span></div>` : `<div class="empty">Belum ada pengeluaran lain bulan ini.</div>`}</div>`;
      return head + strip + heroHtml(m, `Realisasi · ${monthLabel(S.ym)}`) +
        statCards(m, { billNote: `${bills.length} tagihan`, unpaidNote: `${unpaidN} belum dibayar` }) +
        `<div class="grid main" style="margin-top:14px">
          <div class="grid">${m.periods.length ? `<div class="card"><h3>Gaji bulan ini</h3><div class="list">${m.periods.map((p) => salaryRow(p, S.ym)).join("")}</div></div>` : ""}${pivCard}<div class="card"><h3>Tagihan bulan ini</h3>${bills.length ? `<div class="list">${bills.map((b) => billRow(b)).join("")}</div>` : `<div class="empty">Tidak ada tagihan di bulan ini.</div>`}</div>${expCard}</div>
          <div class="grid">
            <div class="card"><h3>Tahun ${ys.months[0].ym.slice(0, 4)}</h3>${chartHtml(ys.months, selIdx)}</div>
            <div class="card stat"><div class="k"><i class="dot out"></i>Total sisa hutang</div><div class="v">${rp(outstanding)}</div><div class="s">${activePlans} cicilan aktif · seluruh periode</div></div>
          </div>
        </div>`;
    }

    const t = ys.total;
    const byCreditor = {};
    ys.months.flatMap((x) => x.bills).forEach((i) => {
      byCreditor[i.group] ??= { bill: 0, paid: 0 };
      byCreditor[i.group].bill += i.amount;
      byCreditor[i.group].paid += i.paid_amount;
    });
    if (t.spent) byCreditor["Pengeluaran lain"] = { bill: t.spent, paid: t.spent };
    if (t.lent) byCreditor["Pinjaman diberikan"] = { bill: t.lent, paid: t.lent };
    const rows = Object.entries(byCreditor).sort((a, b) => b[1].bill - a[1].bill);
    const maxC = Math.max(1, ...rows.map((r) => r[1].bill));
    return head + strip + heroHtml(t, `Realisasi · tahun ${S.year}`) +
      statCards(t, { billNote: "Seluruh bulan", unpaidNote: `Sisa hutang total ${rp(outstanding)}` }) +
      `<div class="grid main" style="margin-top:14px">
        <div class="card"><h3>Pemasukan vs tagihan</h3>${chartHtml(ys.months, -1)}</div>
        <div class="card"><h3>Per pemberi hutang &amp; rutin</h3>${rows.length ? `<div class="list">${rows.map(([name, v]) => `
          <div class="item"><div class="grow"><div class="t">${esc(name)}</div>
            <div class="progress" style="margin-top:6px"><i style="width:${(v.bill / maxC) * 100}%;background:var(--out)"></i></div>
            <div class="d">Dibayar ${rp(v.paid)}</div></div><div class="amt">${rp(v.bill)}</div></div>`).join("")}</div>` : `<div class="empty">Belum ada tagihan di tahun ini.</div>`}</div>
      </div>`;
  }

  function viewNeraca() {
    const m = monthSummary(S.ym);
    const incomes = S.incomes.filter((i) => i.received_on.startsWith(S.ym));
    const bills = [...m.bills].sort((a, b) => a.due_date.localeCompare(b.due_date));
    const y = Number(S.ym.slice(0, 4));
    const ys = yearSummary(y);
    let acc = 0;
    const body = ys.months.map((x) => {
      acc += x.cash;
      return `<tr class="${x.ym === S.ym ? "sel" : ""}"><td>${MONTHS[x.idx]}</td><td>${rp(x.income)}</td><td>${rp(x.incomeReceived)}</td><td>${rp(x.bill)}</td><td>${rp(x.paid)}</td><td>${rp(x.spent + x.lent)}</td><td class="${x.net < 0 ? "out" : "in"}">${rp(x.net)}</td><td class="${x.cash < 0 ? "out" : ""}">${rp(x.cash)}</td><td>${rp(acc)}</td></tr>`;
    }).join("");
    const t = ys.total;

    return `<div class="page-head"><div class="ph"><small class="eyebrow">${eyebrow()}</small><h2>Neraca</h2></div>${periodBar("month")}</div>
      <div class="ledger">
        <div class="card"><h3>Pemasukan</h3><div class="list">
          ${m.periods.map((p) => salaryRow(p, S.ym)).join("")}
          ${incomes.map((i) => `<div class="item"><div class="grow"><div class="t">${esc(i.category)}</div><div class="d">${dateLabel(i.received_on)}${i.note ? ` · ${esc(i.note)}` : ""}</div></div><div class="amt in">${rp(i.amount)}</div></div>`).join("")}
          ${m.repays.map((x) => repayRow(x, false)).join("")}
          ${!m.periods.length && !incomes.length && !m.repays.length ? `<div class="empty">Belum ada pemasukan.</div>` : ""}
        </div>
        <div class="total"><span>Prediksi pemasukan</span><span class="serif">${rp(m.income)}</span></div>
        <div class="total" style="border-top:0;margin-top:2px;padding-top:2px"><span>Sudah diterima</span><span class="serif in">${rp(m.incomeReceived)}</span></div></div>
        <div class="card"><h3>Kewajiban &amp; pengeluaran</h3><div class="list">
          ${bills.map((b) => billRow(b, false)).join("")}${m.exps.map((e) => expRow(e, false)).join("")}${m.lents.map((l) => lentRow(l)).join("")}${!bills.length && !m.exps.length && !m.lents.length ? `<div class="empty">Tidak ada tagihan.</div>` : ""}
        </div>
        <div class="total"><span>Total tagihan</span><span class="serif">${rp(m.bill)}</span></div>
        <div class="total" style="border-top:0;margin-top:2px;padding-top:2px"><span>Sudah dibayar</span><span class="serif out">${rp(m.paid)}</span></div>
        <div class="total" style="border-top:0;margin-top:2px;padding-top:2px"><span>Pengeluaran lain</span><span class="serif out">${rp(m.spent)}</span></div>
        <div class="total" style="border-top:0;margin-top:2px;padding-top:2px"><span>Pinjaman diberikan</span><span class="serif out">${rp(m.lent)}</span></div></div>
      </div>
      <div class="grid cols2" style="margin-top:14px">
        <div class="card stat"><div class="k"><i class="dot gold"></i>Prediksi neraca ${monthLabel(S.ym)}</div>
          <div class="v ${m.net < 0 ? "out" : "in"}" style="font-size:34px">${rp(m.net)}</div>
          <div class="s">Seluruh pemasukan terjadwal − tagihan − pengeluaran</div></div>
        <div class="card stat"><div class="k"><i class="dot in"></i>Realisasi kas ${monthLabel(S.ym)}</div>
          <div class="v ${m.cash < 0 ? "out" : "in"}" style="font-size:34px">${rp(m.cash)}</div>
          <div class="s">Yang sudah diterima − tagihan terbayar − pengeluaran</div></div>
      </div>
      <div class="card" style="margin-top:14px"><h3>Rekap tahun ${y}</h3><div class="tbl-wrap"><table>
        <thead><tr><th>Bulan</th><th>Pemasukan</th><th>Diterima</th><th>Tagihan</th><th>Dibayar</th><th>Pengeluaran &amp; pinjaman</th><th>Prediksi</th><th>Realisasi</th><th>Kas kumulatif</th></tr></thead>
        <tbody>${body}</tbody>
        <tfoot><tr><td>Total</td><td>${rp(t.income)}</td><td>${rp(t.incomeReceived)}</td><td>${rp(t.bill)}</td><td>${rp(t.paid)}</td><td>${rp(t.spent + t.lent)}</td><td>${rp(t.net)}</td><td>${rp(t.cash)}</td><td>${rp(acc)}</td></tr></tfoot>
      </table></div></div>`;
  }

  function viewTagihan() {
    const m = monthSummary(S.ym);
    const bills = [...m.bills].sort((a, b) => a.due_date.localeCompare(b.due_date));
    const paid = bills.filter((b) => b.paid_on);
    const unpaid = bills.filter((b) => !b.paid_on);
    const group = (title, arr, cls) => `<div class="card" style="margin-bottom:14px"><h3>${title} <span class="pill ${cls}">${arr.length}</span></h3>${arr.length ? `<div class="list">${arr.map((b) => billRow(b)).join("")}</div>` : `<div class="empty">Tidak ada.</div>`}</div>`;
    return `<div class="page-head"><div class="ph"><small class="eyebrow">${eyebrow()}</small><h2>Rekap tagihan</h2></div>${periodBar("month")}</div>
      <div class="grid cols4" style="margin-bottom:14px">
        <div class="card stat"><div class="k"><i class="dot gold"></i>Total tagihan</div><div class="v">${rp(m.bill)}</div><div class="s">${bills.length} tagihan</div></div>
        <div class="card stat"><div class="k"><i class="dot in"></i>Sudah dibayar</div><div class="v in">${rp(m.paid)}</div><div class="s">${paid.length} tagihan</div></div>
        <div class="card stat"><div class="k"><i class="dot out"></i>Belum dibayar</div><div class="v out">${rp(m.unpaid)}</div><div class="s">${unpaid.length} tagihan</div></div>
        <div class="card stat"><div class="k"><i class="dot"></i>Prediksi neraca</div><div class="v ${m.net < 0 ? "out" : "in"}">${rp(m.net)}</div><div class="s">Realisasi kas ${rp(m.cash)}</div></div>
      </div>
      ${group("Belum dibayar", unpaid, "warn")}
      ${group("Sudah dibayar", paid, "in")}`;
  }

  function viewPemasukan() {
    const incomes = S.incomes.filter((i) => i.received_on.startsWith(S.ym));
    const salary = [...S.salary].sort((a, b) => b.start_month.localeCompare(a.start_month));
    const m = monthSummary(S.ym);
    return `<div class="page-head"><div class="ph"><small class="eyebrow">${eyebrow()}</small><h2>Pemasukan</h2></div>${periodBar("month")}</div>
      <div class="grid main">
        <div class="grid">
        <div class="card"><h3>Gaji · ${monthLabel(S.ym)}</h3>
          ${m.periods.length ? `<div class="list">${m.periods.map((p) => salaryRow(p, S.ym)).join("")}</div>
            <div class="balance"><span class="muted">Diterima ${rp(m.salaryReceived)} dari ${rp(m.salary)}</span><span class="pill ${m.salaryReceived >= m.salary ? "in" : "warn"}">${m.salaryReceived >= m.salary ? "Lengkap" : `Menunggu ${rp(m.salary - m.salaryReceived)}`}</span></div>` : `<div class="empty">Tidak ada gaji terjadwal di bulan ini.</div>`}
        </div>
        <div class="card"><h3>Pemasukan lain · ${monthLabel(S.ym)}</h3>
          <div class="fab-row"><button class="btn primary sm" data-act="add-income">+ Tambah pemasukan</button><button class="btn ghost sm" data-act="bulk-income">Catat banyak sekaligus</button><button class="btn ghost sm" data-act="import-gopay">Impor GoPay (PDF)</button></div>
          ${incomes.length ? `<div class="list">${incomes.map((i) => `<div class="item"><div class="grow"><div class="t">${esc(i.category)}</div><div class="d">${dateLabel(i.received_on)}${i.note ? ` · ${esc(i.note)}` : ""}</div></div><div class="amt in">${rp(i.amount)}</div><button class="icon-btn" data-act="edit-income" data-id="${i.id}" aria-label="Ubah">⋯</button></div>`).join("")}</div>` : `<div class="empty">Belum ada pemasukan lain di bulan ini.</div>`}
          <div class="balance"><span class="muted">Total diterima bulan ini (gaji + lain)</span><span class="serif in" style="font-size:20px">${rp(m.incomeReceived)}</span></div>
        </div>
        </div>
        <div class="card"><h3>Gaji per periode</h3>
          <div class="fab-row"><button class="btn primary sm" data-act="add-salary">+ Atur periode gaji</button></div>
          ${salary.length ? `<div class="list">${salary.map((p) => `<div class="item"><div class="grow"><div class="t">${esc(p.label)}</div><div class="d">${monthLabel(p.start_month.slice(0, 7))} – ${monthLabel(p.end_month.slice(0, 7))}</div></div><div class="amt">${rp(p.amount)}</div><button class="icon-btn" data-act="edit-salary" data-id="${p.id}" aria-label="Ubah">⋯</button></div>`).join("")}</div>` : `<div class="empty">Belum ada periode gaji.</div>`}
        </div>
      </div>`;
  }

  function expRow(e, withEdit = true) {
    return `<div class="item">
      <div class="grow"><div class="t">${esc(e.category)}${e.note ? ` · ${esc(e.note)}` : ""}</div><div class="d">${dateLabel(e.spent_on)} · pengeluaran</div></div>
      <div class="amt">${rp(e.amount)}</div>
      ${withEdit ? `<button class="icon-btn" data-act="edit-exp" data-id="${e.id}" aria-label="Ubah">⋯</button>` : ""}
    </div>`;
  }

  function viewPengeluaran() {
    const m = monthSummary(S.ym);
    const list = [...m.exps].sort((a, b) => b.spent_on.localeCompare(a.spent_on) || b.created_at.localeCompare(a.created_at));
    const byCat = {};
    list.forEach((e) => { byCat[e.category] = (byCat[e.category] || 0) + e.amount; });
    const cats = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
    const maxC = Math.max(1, ...cats.map((c) => c[1]));
    return `<div class="page-head"><div class="ph"><small class="eyebrow">${eyebrow()}</small><h2>Pengeluaran</h2></div>${periodBar("month")}</div>
      <div class="grid main">
        <div class="card"><h3>Transaksi</h3>
          <div class="fab-row"><button class="btn primary sm" data-act="add-exp">+ Catat pengeluaran</button><button class="btn ghost sm" data-act="bulk-exp">Catat banyak sekaligus</button><button class="btn ghost sm" data-act="import-gopay">Impor GoPay (PDF)</button></div>
          ${list.length ? `<div class="list">${list.map((e) => expRow(e)).join("")}</div>` : `<div class="empty">Belum ada pengeluaran di bulan ini. Catat makan, transport, atau belanja harian.</div>`}
        </div>
        <div class="card"><h3>Total bulan ini</h3>
          <div class="serif out" style="font-size:32px">${rp(m.spent)}</div>
          <div class="muted" style="font-size:13px;margin-bottom:12px">${list.length} transaksi · di luar tagihan dan cicilan</div>
          ${cats.length ? `<div class="list">${cats.map(([c, v]) => `<div class="item"><div class="grow"><div class="t">${esc(c)}</div><div class="progress" style="margin-top:6px"><i style="width:${(v / maxC) * 100}%;background:var(--out)"></i></div></div><div class="amt">${rp(v)}</div></div>`).join("")}</div>` : ""}
        </div>
      </div>`;
  }

  function viewPayLater() {
    const items = billItems(S.ym).filter((b) => b.kind === "pl");
    const cards = S.plAccounts.map((a) => {
      const it = items.find((b) => b.id === a.id);
      const n = plChargesFor(a.id, S.ym).length;
      const state = !it ? `<span class="pill mute">Belum ada tagihan</span>` : it.paid_on ? `<span class="pill in">Lunas ${dateLabel(it.paid_on)}</span>` : isLate(it) ? `<span class="pill out">Terlambat</span>` : `<span class="pill warn">Belum dibayar</span>`;
      return `<div class="card"><div class="plan-top"><div><div class="t" style="font-weight:700;font-size:17px">${esc(a.name)}</div>
        <div class="muted" style="font-size:13px">Jatuh tempo tgl ${a.due_day} · transaksi ditagih ${a.bill_offset ? "bulan berikutnya" : "di bulan yang sama"}</div></div>
        <div>${state}<button class="icon-btn" data-act="edit-pl-acc" data-id="${a.id}" aria-label="Ubah">⋯</button></div></div>
        <div class="serif" style="font-size:28px;margin:10px 0 2px">${rp(it ? it.amount : 0)}</div>
        <div class="muted" style="font-size:13px;margin-bottom:12px">Tagihan ${monthLabel(S.ym)} · ${n} transaksi${it ? ` · jatuh tempo ${dateLabel(it.due_date)}` : ""}</div>
        <button class="btn primary sm" data-act="open-pl" data-id="${a.id}" data-ym="${S.ym}">+ Tambah / lihat transaksi</button></div>`;
    }).join("");
    return `<div class="page-head"><div class="ph"><small class="eyebrow">${eyebrow()}</small><h2>Pay Later</h2></div><div class="controls">${periodBar("month")}<button class="btn primary" data-act="add-pl-acc">+ Akun Pay Later</button></div></div>
      ${cards ? `<div class="grid cols2">${cards}</div>` : `<div class="card"><div class="empty">Belum ada akun Pay Later. Tambahkan SPayLater, TikTok PayLater, Gopay Pinjam, atau sejenisnya, lalu catat transaksinya tiap kali dipakai.</div></div>`}`;
  }

  function viewMaster() {
    const section = (type, title) => {
      const used = (name) => (type === "income" ? S.incomes : S.expenses).filter((x) => x.category === name).length;
      const list = catList(type);
      return `<div class="card"><h3>${title}</h3>
        <div class="fab-row"><button class="btn primary sm" data-act="add-cat" data-type="${type}">+ Tambah kategori</button></div>
        ${list.length ? `<div class="list">${list.map((c) => `<div class="item"><div class="grow"><div class="t">${esc(c.name)}</div><div class="d">Dipakai ${used(c.name)} catatan</div></div><button class="icon-btn" data-act="edit-cat" data-id="${c.id}" aria-label="Ubah">⋯</button></div>`).join("")}</div>` : `<div class="empty">Belum ada kategori.</div>`}
      </div>`;
    };
    return `<div class="page-head"><div class="ph"><small class="eyebrow">Pengaturan</small><h2>Master data</h2></div></div>
      <div class="grid cols2">${section("income", "Kategori pemasukan")}${section("expense", "Kategori pengeluaran")}</div>
      <p class="muted" style="margin-top:16px;font-size:13px">Pemberi hutang dan peminjam dikelola di Hutang &amp; Piutang, begitu pula akun Pay Later. Mengubah nama kategori ikut mengubah catatan lama yang memakainya.</p>`;
  }

  function repayRow({ r: x, loan }, withEdit = true, label = "") {
    return `<div class="item">
      <div class="grow"><div class="t">${label || `Piutang · ${esc(loan.borrower)}${loan.title ? ` · ${esc(loan.title)}` : ""}`}</div>
        <div class="d">Pembayaran diterima ${dateLabel(x.received_on)}</div></div>
      <div class="amt in">${rp(x.amount)}</div>
      ${withEdit ? `<button class="icon-btn" data-act="edit-repay" data-id="${x.id}" aria-label="Ubah">⋯</button>` : ""}
    </div>`;
  }

  const lentRow = (l) => `<div class="item"><div class="grow"><div class="t">Pinjaman ke ${esc(l.borrower)}${l.title ? ` · ${esc(l.title)}` : ""}</div><div class="d">${dateLabel(l.lent_on)} · pinjaman diberikan</div></div><div class="amt">${rp(l.principal)}</div></div>`;

  function loanStats(l) {
    const list = S.repayments.filter((x) => x.loan_id === l.id && x.received_on).sort((a, b) => a.received_on.localeCompare(b.received_on));
    const received = sum(list, (x) => x.amount);
    return { list, received, remain: Math.max(0, l.principal - received), done: l.principal > 0 && received >= l.principal };
  }

  function viewPiutang() {
    const groups = {};
    S.loans.forEach((l) => { (groups[l.borrower.trim().toLowerCase()] ??= []).push(l); });
    const names = Object.keys(groups).sort();
    const waiting = sum(S.loans, (l) => loanStats(l).remain);
    return `<div class="page-head"><div class="ph"><small class="eyebrow">${eyebrow()}</small><h2>Piutang</h2></div><div class="controls"><span class="muted">Belum kembali <b class="serif in">${rp(waiting)}</b></span><button class="btn primary" data-act="add-loan">+ Beri pinjaman</button></div></div>
      ${names.length ? names.map((n) => {
        const plans = groups[n].map((l) => ({ l, st: loanStats(l) }));
        const total = sum(plans, (p) => p.l.principal);
        const remain = sum(plans, (p) => p.st.remain);
        return `<section class="creditor"><header><h3>${esc(groups[n][0].borrower.trim())}</h3><span class="muted">Belum kembali <b class="serif">${rp(remain)}</b> dari ${rp(total)}</span></header>
          ${plans.map(({ l, st }) => `<div class="card plan">
            <div class="plan-top"><div><div class="t">${esc(l.title || "Pinjaman")}</div>
              <div class="muted" style="font-size:13px">Diberikan ${dateLabel(l.lent_on)}</div></div>
              <div>${st.done ? `<span class="pill in">LUNAS</span>` : `<span class="pill warn">Sisa ${rp(st.remain)}</span>`}
              <button class="icon-btn" data-act="edit-loan" data-id="${l.id}" aria-label="Ubah">⋯</button></div></div>
            <div class="plan-meta"><div>Dipinjamkan<b>${rp(l.principal)}</b></div><div>Sudah kembali<b class="in">${rp(st.received)}</b></div><div>Sisa<b class="out">${rp(st.remain)}</b></div></div>
            <div class="progress"><i style="width:${l.principal ? Math.min(100, (st.received / l.principal) * 100) : 0}%"></i></div>
            <div style="display:flex;gap:10px;align-items:center;margin-top:12px;flex-wrap:wrap">${st.done ? "" : `<button class="btn primary sm" data-act="add-repay" data-id="${l.id}">+ Catat pembayaran</button>`}</div>
            ${st.list.length ? `<details class="plan-list" data-id="${l.id}"><summary>Riwayat pembayaran (${st.list.length})</summary><div class="list">${st.list.map((x) => repayRow({ r: x, loan: l }, true, "Pembayaran")).join("")}</div></details>` : ""}
          </div>`).join("")}</section>`;
      }).join("") : `<div class="card"><div class="empty">Belum ada pinjaman yang Anda berikan. Catat pinjaman ke teman atau keluarga di sini. Tidak perlu jadwal, cukup catat setiap kali mereka membayar kembali.</div></div>`}`;
  }

  function viewKewajiban() {
    const seg = (v, label) => `<button data-act="kw" data-v="${v}" class="${S.kw === v ? "active" : ""}">${label}</button>`;
    const body = { rutin: viewRutin, paylater: viewPayLater, piutang: viewPiutang }[S.kw] || viewHutang;
    return `<div class="seg" style="margin-bottom:18px">${seg("hutang", "Hutang")}${seg("rutin", "Rutin bulanan")}${seg("paylater", "Pay Later")}${seg("piutang", "Piutang")}</div>${body()}`;
  }

  function viewRutin() {
    const list = [...S.recurring].sort((x, y) => x.due_day - y.due_day);
    const active = list.filter((e) => recActive(e, S.ym));
    return `<div class="page-head"><div class="ph"><small class="eyebrow">Tagihan tetap tiap bulan</small><h2>Rutin</h2></div><div class="controls"><span class="muted">Total ${monthLabel(S.ym)} <b class="serif out">${rp(sum(active, (e) => (payFor(e.id, S.ym) || e).amount))}</b></span><button class="btn primary" data-act="add-rec">+ Tambah rutin</button></div></div>
      ${list.length ? `<div class="grid cols2">${list.map((e) => {
        const on = recActive(e, S.ym);
        return `<div class="card"><div class="plan-top"><div><div class="t" style="font-weight:700;font-size:17px">${esc(e.name)}</div>
          <div class="muted" style="font-size:13px">Tiap tanggal ${e.due_day} · ${monthLabel(e.start_month.slice(0, 7))} – ${e.end_month ? monthLabel(e.end_month.slice(0, 7)) : "seterusnya"}</div></div>
          <div><span class="pill ${on ? "in" : "mute"}">${on ? "Aktif" : "Tidak aktif bulan ini"}</span><button class="icon-btn" data-act="edit-recexp" data-id="${e.id}" aria-label="Ubah">⋯</button></div></div>
          <div class="serif" style="font-size:26px;margin-top:10px">${rp(e.amount)}<span class="muted" style="font-size:13px;font-family:var(--sans)"> / bulan</span></div></div>`;
      }).join("")}</div>` : `<div class="card"><div class="empty">Belum ada pengeluaran rutin. Tambahkan BPJS, kos, listrik, atau tagihan tetap lainnya.</div></div>`}`;
  }

  function viewHutang() {
    const groups = {};
    S.debts.forEach((d) => { (groups[d.creditor.trim().toLowerCase()] ??= []).push(d); });
    const names = Object.keys(groups).sort((a, b) => a.localeCompare(b));
    const outstanding = sum(S.inst.filter((i) => !i.paid_on), (i) => i.amount);
    return `<div class="page-head"><div class="ph"><small class="eyebrow">${eyebrow()}</small><h2>Hutang</h2></div><div class="controls"><span class="muted">Sisa total <b class="serif out">${rp(outstanding)}</b></span><button class="btn primary" data-act="add-debt">+ Tambah hutang</button></div></div>
      ${names.length ? names.map((n) => {
        const plans = groups[n].map((d) => ({ d, s: planStats(d.id) }));
        const total = sum(plans, (p) => p.s.total);
        const paid = sum(plans, (p) => p.s.paid);
        return `<section class="creditor"><header><h3>${esc(groups[n][0].creditor.trim())}</h3><span class="muted">Sisa <b class="serif">${rp(total - paid)}</b> dari ${rp(total)}</span></header>
          ${plans.map(({ d, s }) => `<div class="card plan">
            <div class="plan-top"><div><div class="t">${esc(d.title || "Cicilan")}</div>
              <div class="muted" style="font-size:13px">${s.count} cicilan${s.list[0] ? ` · mulai ${monthLabel(s.list[0].due_date.slice(0, 7))}` : ""}</div></div>
              <div>${s.done ? `<span class="pill in">LUNAS</span>` : `<span class="pill warn">${s.paidN}/${s.count} dibayar</span>`}
              <button class="icon-btn" data-act="edit-debt" data-id="${d.id}" aria-label="Ubah">⋯</button></div></div>
            <div class="plan-meta"><div>Total<b>${rp(s.total)}</b></div><div>Dibayar<b class="in">${rp(s.paid)}</b></div><div>Sisa<b class="out">${rp(s.total - s.paid)}</b></div></div>
            <div class="progress"><i style="width:${s.count ? (s.paidN / s.count) * 100 : 0}%"></i></div>
            <details class="plan-list" data-id="${d.id}"><summary>Daftar cicilan</summary><div class="list">${s.list.map((i) => `<div class="item ${i.paid_on ? "done" : ""}">${checkBtn(i)}
              <div class="grow"><div class="t">Cicilan ${i.seq}/${s.count}</div><div class="d">${monthLabel(i.due_date.slice(0, 7))} · jatuh tempo ${dateLabel(i.due_date)}${i.paid_on ? ` · dibayar ${dateLabel(i.paid_on)}` : ""}</div></div>
              ${!i.paid_on && isLate(i) ? `<span class="pill out">Terlambat</span>` : ""}
              <div class="amt">${rp(i.amount)}</div><button class="icon-btn" data-act="edit-inst" data-id="${i.id}" aria-label="Ubah">⋯</button></div>`).join("")}</div></details>
          </div>`).join("")}</section>`;
      }).join("") : `<div class="card"><div class="empty">Belum ada hutang tercatat. Tambahkan hutang pertama Anda.</div></div>`}`;
  }

  function render() {
    $$("#tabs button").forEach((b) => b.classList.toggle("active", b.dataset.tab === S.tab));
    const views = { dashboard: viewDashboard, neraca: viewNeraca, tagihan: viewTagihan, pemasukan: viewPemasukan, pengeluaran: viewPengeluaran, kewajiban: viewKewajiban, master: viewMaster };
    const v = $("#view");
    const openIds = $$("details[open]", v).map((d) => d.dataset.id);
    v.innerHTML = views[S.tab]();
    v.style.animation = "none";
    void v.offsetWidth;
    v.style.animation = "";
    $$("details.plan-list", v).forEach((d) => { if (openIds.includes(d.dataset.id)) d.open = true; });
  }

  function formSalary(p = {}) {
    return `<label class="field"><span>Keterangan</span><input name="label" required value="${esc(p.label || "Gaji")}"></label>
      <div class="row2">
        <label class="field"><span>Dari bulan</span><input type="month" name="start" required value="${p.start_month ? p.start_month.slice(0, 7) : S.ym}"></label>
        <label class="field"><span>Sampai bulan</span><input type="month" name="end" required value="${p.end_month ? p.end_month.slice(0, 7) : addMonths(S.ym, 11)}"></label>
      </div>
      <label class="field"><span>Nominal per bulan (Rp)</span><input name="amount" data-money inputmode="numeric" required value="${p.amount ?? ""}"></label>`;
  }

  function salaryPayload(f) {
    if (f.end < f.start) { toast("Bulan akhir harus setelah bulan awal", true); throw new Error("range"); }
    return { label: f.label.trim(), start_month: `${f.start}-01`, end_month: `${f.end}-01`, amount: money(f.amount) };
  }

  function formIncome(i = {}) {
    return `<label class="field"><span>Kategori</span><select name="category">${catOptions("income", i.category)}</select></label>
      <div class="row2">
        <label class="field"><span>Tanggal terima</span><input type="date" name="date" required value="${i.received_on || (S.ym === curYM() ? todayStr() : `${S.ym}-01`)}"></label>
        <label class="field"><span>Nominal (Rp)</span><input name="amount" data-money inputmode="numeric" required value="${i.amount ?? ""}"></label>
      </div>
      <label class="field"><span>Catatan (opsional)</span><input name="note" value="${esc(i.note || "")}"></label>`;
  }

  const confirmDelete = (what) => confirm(`Hapus ${what}? Data dipindah ke Sampah dan bisa dipulihkan.`);
  const nowIso = () => new Date().toISOString();
  const softDelete = (table, col, val, ts, okMsg) => run(sb.from(table).update({ deleted_at: ts }).eq(col, val).is("deleted_at", null), okMsg);

  const actions = {
    prev() { step(-1); },
    next() { step(1); },
    mode(el) { S.mode = el.dataset.v; render(); },

    async toggle(el) {
      if (el.dataset.kind === "rec") return toggleRecurring(el.dataset.id, el.dataset.ym, el);
      if (el.dataset.kind === "pl") return togglePayLater(el.dataset.id, el.dataset.ym, el);
      const i = S.inst.find((x) => x.id === el.dataset.id);
      if (!i) return;
      const prev = i.paid_on;
      i.paid_on = prev ? null : todayStr();
      render();
      const { error } = await sb.from("installments").update({ paid_on: i.paid_on }).eq("id", i.id);
      if (error) { i.paid_on = prev; render(); toast(error.message, true); }
    },

    async "toggle-salary"(el) {
      const p = S.salary.find((x) => x.id === el.dataset.id);
      const ym = el.dataset.ym;
      const r = receiptFor(p.id, ym);
      el.disabled = true;
      if (r) await softDelete("salary_receipts", "id", r.id, nowIso(), "Ditandai belum diterima");
      else await run(sb.from("salary_receipts").insert({ period_id: p.id, month: `${ym}-01`, received_on: todayStr(), amount: p.amount }), "Gaji ditandai diterima");
      await refresh();
    },
    "edit-receipt"(el) {
      const r = S.receipts.find((x) => x.id === el.dataset.id);
      openModal("Gaji diterima", `
        <div class="row2">
          <label class="field"><span>Nominal diterima (Rp)</span><input name="amount" data-money inputmode="numeric" required value="${r.amount}"></label>
          <label class="field"><span>Tanggal diterima</span><input type="date" name="date" required value="${r.received_on}"></label>
        </div>
        <p class="hint">Ubah nominal jika gaji yang masuk berbeda dari yang dijadwalkan.</p>`,
      async (f) => {
        await run(sb.from("salary_receipts").update({ amount: money(f.amount), received_on: f.date }).eq("id", r.id), "Tersimpan");
        await refresh();
      });
    },

    "add-salary"() {
      openModal("Atur periode gaji", formSalary(), async (f) => {
        await run(sb.from("salary_periods").insert(salaryPayload(f)), "Periode gaji ditambahkan");
        await refresh();
      });
    },
    "edit-salary"(el) {
      const p = S.salary.find((x) => x.id === el.dataset.id);
      openModal("Ubah periode gaji", formSalary(p) + `<button type="button" class="btn danger sm" data-act="del-salary" data-id="${p.id}">Hapus periode ini</button>`, async (f) => {
        await run(sb.from("salary_periods").update(salaryPayload(f)).eq("id", p.id), "Tersimpan");
        await refresh();
      });
    },
    async "del-salary"(el) {
      if (!confirmDelete("periode gaji ini")) return;
      const ts = nowIso();
      await softDelete("salary_receipts", "period_id", el.dataset.id, ts);
      await softDelete("salary_periods", "id", el.dataset.id, ts, "Dipindah ke Sampah");
      closeModal();
      await refresh();
    },

    "add-income"() {
      openModal("Tambah pemasukan", formIncome(), async (f) => {
        await run(sb.from("incomes").insert({ category: f.category, received_on: f.date, amount: money(f.amount), note: f.note.trim() || null }), "Pemasukan ditambahkan");
        await refresh();
      });
    },
    "edit-income"(el) {
      const i = S.incomes.find((x) => x.id === el.dataset.id);
      openModal("Ubah pemasukan", formIncome(i) + `<button type="button" class="btn danger sm" data-act="del-income" data-id="${i.id}">Hapus pemasukan ini</button>`, async (f) => {
        await run(sb.from("incomes").update({ category: f.category, received_on: f.date, amount: money(f.amount), note: f.note.trim() || null }).eq("id", i.id), "Tersimpan");
        await refresh();
      });
    },
    async "del-income"(el) {
      if (!confirmDelete("pemasukan ini")) return;
      await softDelete("incomes", "id", el.dataset.id, nowIso(), "Dipindah ke Sampah");
      closeModal();
      await refresh();
    },

    "add-debt"() {
      openModal("Tambah hutang", `
        ${creditorField()}
        <label class="field"><span>Keterangan cicilan (opsional)</span><input name="title" placeholder="mis. Pinjaman motor"></label>
        <div class="row2">
          <label class="field"><span>Nominal per cicilan (Rp)</span><input name="amount" data-money inputmode="numeric" required></label>
          <label class="field"><span>Jumlah cicilan (kali)</span><input type="number" name="count" min="1" max="120" required value="6"></label>
        </div>
        <div class="row2">
          <label class="field"><span>Mulai bulan</span><input type="month" name="start" required value="${S.ym}"></label>
          <label class="field"><span>Tanggal jatuh tempo</span>${daySelect("day", S.ym, 25, "start")}</label>
        </div>
        <p class="hint">Cicilan dibuat otomatis tiap bulan. Pilih "Akhir bulan" agar jatuh tempo selalu di hari terakhir tiap bulan (30, 31, atau 28/29).</p>`,
      async (f) => {
        const count = Number(f.count), day = dayValue(f.day), amount = money(f.amount);
        const debt = await run(sb.from("debts").insert({ creditor: resolveCreditor(f), title: f.title.trim() || null }).select().single());
        const rows = Array.from({ length: count }, (_, k) => ({ debt_id: debt.id, seq: k + 1, due_date: dueDateFor(addMonths(f.start, k), day), amount }));
        const { error } = await sb.from("installments").insert(rows);
        if (error) {
          await sb.from("debts").delete().eq("id", debt.id);
          toast(error.message, true);
          throw error;
        }
        toast(`${count} cicilan dibuat`);
        S.ym = f.start;
        await refresh();
      });
    },
    "edit-debt"(el) {
      const d = S.debts.find((x) => x.id === el.dataset.id);
      openModal("Ubah hutang", `
        ${creditorField(d.creditor)}
        <label class="field"><span>Keterangan</span><input name="title" value="${esc(d.title || "")}"></label>
        <button type="button" class="btn danger sm" data-act="del-debt" data-id="${d.id}">Hapus hutang beserta seluruh cicilan</button>`,
      async (f) => {
        await run(sb.from("debts").update({ creditor: resolveCreditor(f), title: f.title.trim() || null }).eq("id", d.id), "Tersimpan");
        await refresh();
      });
    },
    async "del-debt"(el) {
      if (!confirmDelete("hutang ini beserta seluruh cicilannya")) return;
      const ts = nowIso();
      await softDelete("installments", "debt_id", el.dataset.id, ts);
      await softDelete("debts", "id", el.dataset.id, ts, "Dipindah ke Sampah");
      closeModal();
      await refresh();
    },

    "edit-inst"(el) {
      const i = S.inst.find((x) => x.id === el.dataset.id);
      const d = debtById()[i.debt_id];
      openModal(`${d.creditor} · cicilan ${i.seq}`, `
        <div class="row2">
          <label class="field"><span>Nominal (Rp)</span><input name="amount" data-money inputmode="numeric" required value="${i.amount}"></label>
          <label class="field"><span>Jatuh tempo</span><input type="date" name="due" required value="${i.due_date}"></label>
        </div>
        <label class="field"><span>Tanggal dibayar</span><input type="date" name="paid" value="${i.paid_on || ""}"></label>
        <p class="hint">Kosongkan tanggal dibayar jika belum dibayar.</p><button type="button" class="btn danger sm" data-act="del-inst" data-id="${i.id}">Hapus cicilan ini</button>`,
      async (f) => {
        await run(sb.from("installments").update({ amount: money(f.amount), due_date: f.due, paid_on: f.paid || null }).eq("id", i.id), "Tersimpan");
        await refresh();
      });
    },
  };

  async function toggleRecurring(expId, ym, el) {
    const e = S.recurring.find((x) => x.id === expId);
    const p = payFor(expId, ym);
    el.disabled = true;
    if (p && p.paid_on) await run(sb.from("recurring_payments").update({ paid_on: null }).eq("id", p.id));
    else if (p) await run(sb.from("recurring_payments").update({ paid_on: todayStr() }).eq("id", p.id), "Ditandai dibayar");
    else await run(sb.from("recurring_payments").insert({ expense_id: expId, month: `${ym}-01`, amount: e.amount, paid_on: todayStr() }), "Ditandai dibayar");
    await refresh();
  }

  function formRec(e = {}) {
    return `<label class="field"><span>Nama</span><input name="name" required placeholder="mis. BPJS Kesehatan" value="${esc(e.name || "")}"></label>
      <div class="row2">
        <label class="field"><span>Nominal / bulan (Rp)</span><input name="amount" data-money inputmode="numeric" required value="${e.amount ?? ""}"></label>
        <label class="field"><span>Tanggal jatuh tempo</span>${daySelect("day", e.start_month ? e.start_month.slice(0, 7) : S.ym, e.due_day ?? 25, "start")}</label>
      </div>
      <div class="row2">
        <label class="field"><span>Mulai bulan</span><input type="month" name="start" required value="${e.start_month ? e.start_month.slice(0, 7) : S.ym}"></label>
        <label class="field"><span>Sampai bulan (opsional)</span><input type="month" name="end" value="${e.end_month ? e.end_month.slice(0, 7) : ""}"></label>
      </div>`;
  }

  function recPayload(f) {
    if (f.end && f.end < f.start) { toast("Bulan akhir harus setelah bulan awal", true); throw new Error("range"); }
    return { name: f.name.trim(), amount: money(f.amount), due_day: dayValue(f.day), start_month: `${f.start}-01`, end_month: f.end ? `${f.end}-01` : null };
  }

  Object.assign(actions, {
    "add-rec"() {
      openModal("Tambah pengeluaran rutin", formRec() + `<p class="hint">Kosongkan "sampai bulan" jika berlaku terus. Pilih "Akhir bulan" agar jatuh tempo selalu di hari terakhir tiap bulan.</p>`, async (f) => {
        await run(sb.from("recurring_expenses").insert(recPayload(f)), "Pengeluaran rutin ditambahkan");
        await refresh();
      });
    },
    "edit-recexp"(el) {
      const e = S.recurring.find((x) => x.id === el.dataset.id);
      openModal("Ubah pengeluaran rutin", formRec(e) + `<p class="hint">Perubahan nominal berlaku untuk bulan yang belum dibayar. Bulan yang sudah dibayar tetap.</p><button type="button" class="btn sm" data-act="stop-rec" data-id="${e.id}" data-ym="${S.ym}">Hentikan mulai ${monthLabel(S.ym)}</button> <button type="button" class="btn danger sm" data-act="del-recexp" data-id="${e.id}">Hapus rutin ini</button>`, async (f) => {
        await run(sb.from("recurring_expenses").update(recPayload(f)).eq("id", e.id), "Tersimpan");
        await refresh();
      });
    },
    async "del-recexp"(el) {
      if (!confirmDelete("pengeluaran rutin ini beserta riwayat pembayarannya")) return;
      const ts = nowIso();
      await softDelete("recurring_payments", "expense_id", el.dataset.id, ts);
      await softDelete("recurring_expenses", "id", el.dataset.id, ts, "Dipindah ke Sampah");
      closeModal();
      await refresh();
    },
    "edit-rec"(el) {
      const e = S.recurring.find((x) => x.id === el.dataset.id);
      const ym = el.dataset.ym;
      const p = payFor(e.id, ym);
      openModal(`${e.name} · ${monthLabel(ym)}`, `
        <div class="row2">
          <label class="field"><span>Nominal bulan ini (Rp)</span><input name="amount" data-money inputmode="numeric" required value="${p ? p.amount : e.amount}"></label>
          <label class="field"><span>Tanggal dibayar</span><input type="date" name="paid" value="${p && p.paid_on ? p.paid_on : ""}"></label>
        </div>
        <p class="hint">Ubah nominal hanya untuk bulan ini, misalnya tagihan listrik yang berbeda tiap bulan. Kosongkan tanggal jika belum dibayar.</p><button type="button" class="btn sm" data-act="stop-rec" data-id="${e.id}" data-ym="${ym}">Hentikan rutin mulai bulan ini</button>`,
      async (f) => {
        const payload = { amount: money(f.amount), paid_on: f.paid || null };
        if (p) await run(sb.from("recurring_payments").update(payload).eq("id", p.id), "Tersimpan");
        else await run(sb.from("recurring_payments").insert({ expense_id: e.id, month: `${ym}-01`, ...payload }), "Tersimpan");
        await refresh();
      });
    },
  });

  async function togglePayLater(accId, ym, el) {
    const total = sum(plChargesFor(accId, ym), (c) => c.amount);
    const pay = plPayFor(accId, ym);
    el.disabled = true;
    if (pay && pay.paid_on && pay.amount >= total) await run(sb.from("paylater_payments").update({ paid_on: null }).eq("id", pay.id), "Ditandai belum dibayar");
    else if (pay) await run(sb.from("paylater_payments").update({ amount: total, paid_on: todayStr() }).eq("id", pay.id), "Ditandai dibayar");
    else await run(sb.from("paylater_payments").insert({ account_id: accId, month: `${ym}-01`, amount: total, paid_on: todayStr() }), "Ditandai dibayar");
    await refresh();
  }

  function openPayLater(a, ym) {
    const all = S.plCharges.filter((c) => c.account_id === a.id);
    const ch = all.filter((c) => c.bill_month.slice(0, 7) === ym).sort((x, y) => x.charged_on.localeCompare(y.charged_on));
    const total = sum(ch, (c) => c.amount);
    const months = [...new Set(all.map((c) => c.bill_month.slice(0, 7)))].sort();
    const chips = months.length ? `<div class="chips">${months.map((m) => `<button type="button" class="chip ${m === ym ? "on" : ""}" data-act="open-pl" data-id="${a.id}" data-ym="${m}">${monthLabel(m)} · ${rp(sum(all.filter((c) => c.bill_month.slice(0, 7) === m), (c) => c.amount))}</button>`).join("")}</div>` : "";
    const list = ch.length ? `<div class="list" style="margin-bottom:16px">${ch.map((c) => `<div class="item"><div class="grow"><div class="t">${esc(c.note || "Transaksi")}</div><div class="d">${dateLabel(c.charged_on)}</div></div><div class="amt">${rp(c.amount)}</div><button type="button" class="icon-btn" data-act="del-pl-charge" data-id="${c.id}" data-acc="${a.id}" data-ym="${ym}" aria-label="Hapus transaksi">×</button></div>`).join("")}</div>` : `<div class="empty" style="padding:8px 0 16px">Belum ada transaksi di tagihan ${monthLabel(ym)}.</div>`;
    const offsetStart = addMonths(todayStr().slice(0, 7), a.bill_offset);
    openModal(`${a.name} · ${monthLabel(ym)}`, `
      <div class="serif" style="font-size:30px">${rp(total)}</div>
      <div class="muted" style="margin-bottom:12px">Tagihan ${monthLabel(ym)} · jatuh tempo ${dateLabel(dueDateFor(ym, a.due_day))} · ${ch.length} transaksi</div>
      ${chips}
      ${list}
      <h4>Tambah transaksi</h4>
      <div class="row2">
        <label class="field"><span>Nominal (Rp)</span><input name="amount" data-money inputmode="numeric" required></label>
        <label class="field"><span>Tanggal transaksi</span><input type="date" name="date" required value="${todayStr()}"></label>
      </div>
      <label class="field"><span>Catatan (opsional)</span><input name="note" placeholder="mis. tiket pesawat"></label>
      <div class="row2">
        <label class="field"><span>Ditagih di bulan</span><input type="month" name="month" required value="${offsetStart}"></label>
        <label class="field"><span>Ulangi (bulan)</span><input type="number" name="repeat" min="1" max="36" value="1"></label>
      </div>
      <p class="hint" id="pl-hint"></p>`,
    async (f) => {
      const n = Math.max(1, Math.min(36, Number(f.repeat) || 1));
      const rows = Array.from({ length: n }, (_, k) => ({ account_id: a.id, charged_on: f.date, bill_month: `${addMonths(f.month, k)}-01`, amount: money(f.amount), note: f.note.trim() || null }));
      await run(sb.from("paylater_charges").insert(rows), `Masuk ke tagihan ${monthLabel(f.month)}${n > 1 ? ` dan ${n - 1} bulan berikutnya` : ""}`);
      await refresh();
      openPayLater(a, f.month);
      return "keep";
    }, "Tambah");
    const dateEl = $('[name="date"]', modal);
    const monthEl = $('[name="month"]', modal);
    const repeatEl = $('[name="repeat"]', modal);
    const hint = $("#pl-hint", modal);
    const showHint = () => {
      if (!monthEl.value) return;
      const n = Math.max(1, Number(repeatEl.value) || 1);
      hint.textContent = `Transaksi masuk ke tagihan ${monthLabel(monthEl.value)}, jatuh tempo ${dateLabel(dueDateFor(monthEl.value, a.due_day))}${n > 1 ? `, diulang ${n} bulan` : ""}. Tanggal jatuh tempo mengikuti pengaturan akun.`;
    };
    dateEl.addEventListener("change", () => { if (dateEl.value) monthEl._dp.set(addMonths(dateEl.value.slice(0, 7), a.bill_offset)); showHint(); });
    monthEl.addEventListener("change", showHint);
    repeatEl.addEventListener("input", showHint);
    showHint();
  }

  const formPlAcc = (a = {}) => `<label class="field"><span>Nama</span><input name="name" required placeholder="mis. SPayLater" value="${esc(a.name || "")}"></label>
      <div class="row2">
        <label class="field"><span>Jatuh tempo tanggal</span>${daySelect("day", null, a.due_day ?? 25)}</label>
        <label class="field"><span>Transaksi ditagih</span><select name="offset"><option value="0" ${a.bill_offset === 0 ? "selected" : ""}>Bulan yang sama</option><option value="1" ${a.bill_offset === 1 || a.bill_offset === undefined ? "selected" : ""}>Bulan berikutnya</option></select></label>
      </div>`;
  const plAccPayload = (f) => ({ name: f.name.trim(), due_day: dayValue(f.day), bill_offset: Number(f.offset) });

  Object.assign(actions, {
    "open-pl"(el) { openPayLater(S.plAccounts.find((x) => x.id === el.dataset.id), el.dataset.ym); },
    "add-pl-acc"() {
      openModal("Tambah akun Pay Later", formPlAcc() + `<p class="hint">"Bulan berikutnya" artinya belanja di bulan ini baru ditagih bulan depan. Tiap transaksi tetap bisa dipindah bulan saat dicatat.</p>`, async (f) => {
        await run(sb.from("paylater_accounts").insert(plAccPayload(f)), "Akun ditambahkan");
        await refresh();
      });
    },
    "edit-pl-acc"(el) {
      const a = S.plAccounts.find((x) => x.id === el.dataset.id);
      openModal("Ubah akun Pay Later", formPlAcc(a) + `<button type="button" class="btn danger sm" data-act="del-pl-acc" data-id="${a.id}">Hapus akun beserta transaksinya</button>`, async (f) => {
        await run(sb.from("paylater_accounts").update(plAccPayload(f)).eq("id", a.id), "Tersimpan");
        await refresh();
      });
    },
    async "del-pl-acc"(el) {
      if (!confirmDelete("akun Pay Later ini beserta seluruh transaksinya")) return;
      const ts = nowIso();
      await softDelete("paylater_charges", "account_id", el.dataset.id, ts);
      await softDelete("paylater_payments", "account_id", el.dataset.id, ts);
      await softDelete("paylater_accounts", "id", el.dataset.id, ts, "Dipindah ke Sampah");
      closeModal();
      await refresh();
    },
    async "del-pl-charge"(el) {
      await softDelete("paylater_charges", "id", el.dataset.id, nowIso(), "Transaksi dihapus");
      await refresh();
      openPayLater(S.plAccounts.find((x) => x.id === el.dataset.acc), el.dataset.ym);
    },
  });

  const catLabel = { income: "pemasukan", expense: "pengeluaran" };
  const catTable = { income: ["incomes", "category"], expense: ["expenses", "category"] };

  Object.assign(actions, {
    "goto-master"() { S.tab = "master"; render(); window.scrollTo({ top: 0 }); },
    "add-cat"(el) {
      const type = el.dataset.type;
      openModal(`Tambah kategori ${catLabel[type]}`, `<label class="field"><span>Nama kategori</span><input name="name" required maxlength="40" placeholder="${type === "income" ? "mis. Freelance" : "mis. Langganan"}"></label>`, async (f) => {
        const name = f.name.trim();
        if (catList(type).some((c) => c.name.toLowerCase() === name.toLowerCase())) { toast("Kategori itu sudah ada", true); throw new Error("dup"); }
        await run(sb.from("categories").insert({ type, name }), "Kategori ditambahkan");
        await refresh();
      });
    },
    "edit-cat"(el) {
      const c = S.categories.find((x) => x.id === el.dataset.id);
      openModal(`Ubah kategori ${catLabel[c.type]}`, `<label class="field"><span>Nama kategori</span><input name="name" required maxlength="40" value="${esc(c.name)}"></label>
        <p class="hint">Catatan lama yang memakai kategori ini ikut berganti nama. Jika dihapus, catatan lama tetap tersimpan dengan nama kategori tersebut.</p>
        <button type="button" class="btn danger sm" data-act="del-cat" data-id="${c.id}">Hapus kategori ini</button>`, async (f) => {
        const name = f.name.trim();
        if (catList(c.type).some((x) => x.id !== c.id && x.name.toLowerCase() === name.toLowerCase())) { toast("Kategori itu sudah ada", true); throw new Error("dup"); }
        await run(sb.from("categories").update({ name }).eq("id", c.id));
        if (name !== c.name) { const [t, col] = catTable[c.type]; await run(sb.from(t).update({ [col]: name }).eq(col, c.name), "Tersimpan"); }
        else toast("Tersimpan");
        await refresh();
      });
    },
    async "del-cat"(el) {
      const c = S.categories.find((x) => x.id === el.dataset.id);
      if (!confirmDelete(`kategori ${c.name}`)) return;
      await softDelete("categories", "id", c.id, nowIso(), "Dipindah ke Sampah");
      closeModal();
      await refresh();
    },
  });

  const loanForm = (l = {}) => `${personField("borrower", l.borrower || "")}
      <label class="field"><span>Keterangan (opsional)</span><input name="title" placeholder="mis. Pinjaman darurat" value="${esc(l.title || "")}"></label>
      <div class="row2">
        <label class="field"><span>Jumlah dipinjamkan (Rp)</span><input name="principal" data-money inputmode="numeric" required value="${l.principal ?? ""}"></label>
        <label class="field"><span>Tanggal diberikan</span><input type="date" name="lent_on" required value="${l.lent_on || todayStr()}"></label>
      </div>`;

  Object.assign(actions, {
    "add-loan"() {
      openModal("Beri pinjaman", `${loanForm()}<p class="hint">Pinjaman langsung mengurangi saldo pada tanggal diberikan. Tidak ada jadwal atau jatuh tempo. Saat peminjam membayar kembali, catat lewat tombol "Catat pembayaran", berapa kali pun dicicil.</p>`, async (f) => {
        await run(sb.from("loans_given").insert({ borrower: resolvePerson("borrower", f), title: f.title.trim() || null, principal: money(f.principal), lent_on: f.lent_on }), "Pinjaman dicatat");
        await refresh();
      });
    },
    "edit-loan"(el) {
      const l = S.loans.find((x) => x.id === el.dataset.id);
      openModal("Ubah pinjaman", `${loanForm(l)}<button type="button" class="btn danger sm" data-act="del-loan" data-id="${l.id}">Hapus pinjaman beserta riwayat pembayarannya</button>`, async (f) => {
        await run(sb.from("loans_given").update({ borrower: resolvePerson("borrower", f), title: f.title.trim() || null, principal: money(f.principal), lent_on: f.lent_on }).eq("id", l.id), "Tersimpan");
        await refresh();
      });
    },
    async "del-loan"(el) {
      if (!confirmDelete("pinjaman ini beserta riwayat pembayarannya")) return;
      const ts = nowIso();
      await softDelete("loan_repayments", "loan_id", el.dataset.id, ts);
      await softDelete("loans_given", "id", el.dataset.id, ts, "Dipindah ke Sampah");
      closeModal();
      await refresh();
    },
    "add-repay"(el) {
      const l = S.loans.find((x) => x.id === el.dataset.id);
      const st = loanStats(l);
      openModal(`Pembayaran dari ${l.borrower}`, `
        <div class="row2">
          <label class="field"><span>Nominal diterima (Rp)</span><input name="amount" data-money inputmode="numeric" required value="${st.remain || ""}"></label>
          <label class="field"><span>Tanggal diterima</span><input type="date" name="got" required value="${todayStr()}"></label>
        </div>
        <p class="hint">Sisa yang belum kembali ${rp(st.remain)}. Boleh dicatat sebagian, berapa kali pun.</p>`,
      async (f) => {
        await run(sb.from("loan_repayments").insert({ loan_id: l.id, received_on: f.got, amount: money(f.amount) }), "Pembayaran dicatat");
        await refresh();
      }, "Catat");
    },
    "edit-repay"(el) {
      const x = S.repayments.find((v) => v.id === el.dataset.id);
      const loan = S.loans.find((l) => l.id === x.loan_id);
      openModal(`Pembayaran dari ${loan.borrower}`, `
        <div class="row2">
          <label class="field"><span>Nominal (Rp)</span><input name="amount" data-money inputmode="numeric" required value="${x.amount}"></label>
          <label class="field"><span>Tanggal diterima</span><input type="date" name="got" required value="${x.received_on}"></label>
        </div>
        <button type="button" class="btn danger sm" data-act="del-repay" data-id="${x.id}">Hapus pembayaran ini</button>`,
      async (f) => {
        await run(sb.from("loan_repayments").update({ amount: money(f.amount), received_on: f.got }).eq("id", x.id), "Tersimpan");
        await refresh();
      });
    },
    async "del-repay"(el) {
      if (!confirmDelete("pembayaran ini")) return;
      await softDelete("loan_repayments", "id", el.dataset.id, nowIso(), "Dipindah ke Sampah");
      closeModal();
      await refresh();
    },
  });

  let trashCache = {};
  const TRASH = [
    ["salary_periods", "Gaji", (r) => `${r.label} · ${monthLabel(r.start_month.slice(0, 7))} – ${monthLabel(r.end_month.slice(0, 7))} · ${rp(r.amount)}`],
    ["incomes", "Pemasukan", (r) => `${r.category} · ${dateLabel(r.received_on)} · ${rp(r.amount)}`],
    ["expenses", "Pengeluaran", (r) => `${r.category}${r.note ? ` · ${r.note}` : ""} · ${dateLabel(r.spent_on)} · ${rp(r.amount)}`],
    ["debts", "Hutang", (r) => `${r.creditor}${r.title ? ` · ${r.title}` : ""}`],
    ["installments", "Cicilan", (r) => `${(debtById()[r.debt_id] || {}).creditor || "-"} · ke-${r.seq} · ${dateLabel(r.due_date)} · ${rp(r.amount)}`],
    ["recurring_expenses", "Rutin", (r) => `${r.name} · ${rp(r.amount)}/bulan`],
    ["categories", "Kategori", (r) => `${r.type === "income" ? "Pemasukan" : "Pengeluaran"} · ${r.name}`],
    ["loans_given", "Piutang", (r) => `${r.borrower}${r.title ? ` · ${r.title}` : ""} · ${rp(r.principal)}`],
    ["loan_repayments", "Pembayaran piutang", (r) => `${(S.loans.find((l) => l.id === r.loan_id) || {}).borrower || "-"} · diterima ${dateLabel(r.received_on)} · ${rp(r.amount)}`],
    ["paylater_accounts", "Pay Later", (r) => `${r.name} · jatuh tempo tgl ${r.due_day}`],
    ["paylater_charges", "Transaksi Pay Later", (r) => `${(S.plAccounts.find((a) => a.id === r.account_id) || {}).name || "-"} · ${r.note || "Transaksi"} · ${dateLabel(r.charged_on)} · ${rp(r.amount)}`],
  ];
  const FORM_EXP = (e = {}) => `<label class="field"><span>Kategori</span><select name="category">${catOptions("expense", e.category)}</select></label>
      <div class="row2">
        <label class="field"><span>Tanggal</span><input type="date" name="date" required value="${e.spent_on || (S.ym === curYM() ? todayStr() : `${S.ym}-01`)}"></label>
        <label class="field"><span>Nominal (Rp)</span><input name="amount" data-money inputmode="numeric" required value="${e.amount ?? ""}"></label>
      </div>
      <label class="field"><span>Catatan (opsional)</span><input name="note" placeholder="mis. makan siang" value="${esc(e.note || "")}"></label>`;
  const expPayload = (f) => ({ category: f.category, spent_on: f.date, amount: money(f.amount), note: f.note.trim() || null });

  const gpNote = (r) => `${r.desc} · GoPay ${r.id}`;

  function gpDuplicate(r, type) {
    const list = type === "income" ? S.incomes : S.expenses;
    const dateKey = type === "income" ? "received_on" : "spent_on";
    const same = list.find((x) => (x.note || "").includes(`GoPay ${r.id}`));
    if (same) return `Sudah pernah diimpor (ID transaksi sama, tercatat ${dateLabel(same[dateKey])})`;
    const near = list.find((x) => x[dateKey] === r.date && x.amount === Math.abs(r.amount));
    if (near) return `Mungkin sudah tercatat: ${near.category}${near.note ? ` · ${near.note}` : ""}, ${dateLabel(near[dateKey])}, ${rp(near.amount)}`;
    return "";
  }

  function gpBuild(parsed) {
    const names = { expense: catList("expense").map((c) => c.name), income: catList("income").map((c) => c.name) };
    let coins = 0;
    const items = [];
    parsed.rows.forEach((r) => {
      const c = GoPay.classify(r, parsed.owner);
      if (c.kind === "skip") { coins++; return; }
      const dup = gpDuplicate(r, c.type);
      const decide = [c.kind === "review" ? c.flag : "", dup].filter(Boolean);
      const info = c.kind === "ok" && c.flag ? [c.flag] : [];
      const fallback = c.type === "income" ? CATEGORIES : EXP_CATS;
      const avail = names[c.type].length ? names[c.type] : fallback;
      const cat = c.type === "income" ? (avail.find((n) => n === "Lainnya") || avail[0]) : GoPay.guessCategory(r.desc, avail);
      items.push({ i: items.length, r, type: c.type, cat, decide, info, checked: !decide.length });
    });
    return { items, coins };
  }

  function gpRow(it) {
    const out = it.type === "expense";
    return `<div class="gp-row ${it.decide.length ? "warn" : ""}">
      <input type="checkbox" id="gp-${it.i}" name="sel_${it.i}" data-gp="${it.i}" ${it.checked ? "checked" : ""}>
      <label for="gp-${it.i}" class="gp-main">
        <span class="gp-t">${esc(it.r.desc)}</span>
        <span class="gp-d">${dateLabel(it.r.date)} · ${esc(it.r.time)}</span>
        ${it.decide.map((t) => `<span class="gp-note warn">⚠ ${esc(t)}</span>`).join("")}
        ${it.info.map((t) => `<span class="gp-note">${esc(t)}</span>`).join("")}
      </label>
      <div class="field"><select name="cat_${it.i}" aria-label="Kategori">${catOptions(it.type, it.cat)}</select></div>
      <div class="amt ${out ? "" : "in"}">${out ? "-" : "+"}${rp(Math.abs(it.r.amount))}</div>
    </div>`;
  }

  function gpPreview(parsed) {
    const { items, coins } = gpBuild(parsed);
    const decide = items.filter((x) => x.decide.length);
    const exp = items.filter((x) => !x.decide.length && x.type === "expense");
    const inc = items.filter((x) => !x.decide.length && x.type === "income");
    const group = (title, list, hint) => (list.length ? `<div class="gp-group"><div class="gp-head"><h4>${title} (${list.length})</h4><label class="gp-all"><input type="checkbox" data-gp-all ${list.every((x) => x.checked) ? "checked" : ""}> Pilih semua</label></div>${hint ? `<p class="muted gp-hint">${hint}</p>` : ""}${list.map(gpRow).join("")}</div>` : "");
    const body = `<p class="muted gp-sum">Periode ${esc(parsed.period || "-")} · ${items.length} transaksi terbaca${coins ? ` · ${coins} cashback GoPay Coins diabaikan` : ""}. Centang yang ingin dimasukkan, lalu ubah kategori bila perlu.</p>
      <div id="gp-total" class="gp-total"></div>
      ${group("Perlu keputusan Anda", decide, "Tidak dicentang otomatis karena kemungkinan sudah tercatat atau bukan pengeluaran/pemasukan sebenarnya.")}
      ${group("Pengeluaran", exp)}
      ${group("Pemasukan", inc)}`;
    modal.classList.add("wide");
    openModal("Impor riwayat GoPay", body, async (f) => {
      const pick = items.filter((it) => f[`sel_${it.i}`] === "on");
      if (!pick.length) { toast("Belum ada transaksi yang dipilih", true); return "keep"; }
      const mk = (it) => ({ category: f[`cat_${it.i}`], amount: Math.abs(it.r.amount), note: gpNote(it.r) });
      const exps = pick.filter((it) => it.type === "expense").map((it) => ({ ...mk(it), spent_on: it.r.date }));
      const incs = pick.filter((it) => it.type === "income").map((it) => ({ ...mk(it), received_on: it.r.date }));
      try {
        if (exps.length) await run(sb.from("expenses").insert(exps));
        if (incs.length) await run(sb.from("incomes").insert(incs));
        toast(`${exps.length} pengeluaran dan ${incs.length} pemasukan dimasukkan`);
      } finally {
        await refresh();
      }
    }, "Masukkan");

    const bodyEl = $("#modal-body");
    const recalc = () => {
      const on = $$("[data-gp]:checked", bodyEl).map((el) => items[Number(el.dataset.gp)]);
      const e = sum(on.filter((x) => x.type === "expense"), (x) => Math.abs(x.r.amount));
      const i = sum(on.filter((x) => x.type === "income"), (x) => x.r.amount);
      $("#gp-total").innerHTML = `Dipilih <b>${on.length}</b> transaksi · pengeluaran <b class="out">${rp(e)}</b> · pemasukan <b class="in">${rp(i)}</b>`;
      $("#modal-submit").textContent = on.length ? `Masukkan ${on.length} transaksi` : "Masukkan";
    };
    bodyEl.onchange = (ev) => {
      if (ev.target.matches("[data-gp-all]")) $$("[data-gp]", ev.target.closest(".gp-group")).forEach((el) => { el.checked = ev.target.checked; });
      recalc();
    };
    recalc();
  }

  function pickGoPayPdf() {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "application/pdf,.pdf";
    input.addEventListener("change", async () => {
      const file = input.files[0];
      if (!file) return;
      toast("Membaca PDF…");
      try {
        gpPreview(await GoPay.parseFile(file));
      } catch (e) {
        toast(e.message || "Gagal membaca PDF", true);
      }
    });
    input.click();
  }

  const BULK_ROWS = 3;

  function bulkRow(type) {
    return `<div class="bulk-row">
      <div class="field"><select name="cat" aria-label="Kategori">${catOptions(type)}</select></div>
      <div class="field"><input name="amt" data-money inputmode="numeric" placeholder="Nominal" aria-label="Nominal"></div>
      <div class="field"><input name="nt" placeholder="Catatan (opsional)" aria-label="Catatan"></div>
      <button type="button" class="icon-btn" data-act="bulk-del" aria-label="Hapus baris">&times;</button>
    </div>`;
  }

  function bindMoney(root) {
    $$("[data-money]", root).forEach((el) => {
      if (el.dataset.bound) return;
      el.dataset.bound = "1";
      el.addEventListener("input", () => { const d = el.value.replace(/\D/g, ""); el.value = d ? Number(d).toLocaleString("id-ID") : ""; });
    });
  }

  function openBulk(type) {
    const isExp = type === "expense";
    const body = `<label class="field"><span>Tanggal untuk semua transaksi</span><input type="date" name="date" required value="${S.ym === curYM() ? todayStr() : `${S.ym}-01`}"></label>
      <div id="bulk-rows" data-type="${type}">${Array.from({ length: BULK_ROWS }, () => bulkRow(type)).join("")}</div>
      <button type="button" class="btn ghost sm" data-act="bulk-add">+ Tambah baris</button>
      <div id="bulk-total" class="gp-total"></div>`;
    openModal(isExp ? "Catat banyak pengeluaran" : "Catat banyak pemasukan", body, async (f) => {
      const rows = $$(".bulk-row", $("#bulk-rows")).map((r) => ({ category: $("[name=cat]", r).value, amount: money($("[name=amt]", r).value), note: $("[name=nt]", r).value.trim() || null }));
      const filled = rows.filter((r) => r.amount || r.note);
      if (filled.some((r) => !r.amount)) { toast("Ada baris yang berisi catatan tapi nominalnya kosong", true); return "keep"; }
      if (!filled.length) { toast("Isi minimal satu transaksi", true); return "keep"; }
      const dateKey = isExp ? "spent_on" : "received_on";
      await run(sb.from(isExp ? "expenses" : "incomes").insert(filled.map((r) => ({ ...r, [dateKey]: f.date }))), `${filled.length} ${isExp ? "pengeluaran" : "pemasukan"} dicatat`);
      await refresh();
    }, "Simpan semua");
    const box = $("#bulk-rows");
    const recalc = () => {
      const vals = $$("[name=amt]", box).map((el) => money(el.value)).filter(Boolean);
      $("#bulk-total").innerHTML = `${vals.length} transaksi · total <b class="${isExp ? "out" : "in"}">${rp(sum(vals, (v) => v))}</b>`;
    };
    $("#modal-body").oninput = recalc;
    bindMoney(box);
    recalc();
  }

  Object.assign(actions, {
    "import-gopay"() { pickGoPayPdf(); },
    "bulk-exp"() { openBulk("expense"); },
    "bulk-income"() { openBulk("income"); },
    "bulk-add"() {
      const box = $("#bulk-rows");
      box.insertAdjacentHTML("beforeend", bulkRow(box.dataset.type));
      bindMoney(box);
      $$(".bulk-row", box).pop().querySelector("[name=amt]").focus();
    },
    "bulk-del"(el) {
      const box = $("#bulk-rows");
      if ($$(".bulk-row", box).length > 1) el.closest(".bulk-row").remove();
      $("#modal-body").oninput();
    },
    kw(el) { S.kw = el.dataset.v; render(); },

    "add-exp"() {
      openModal("Catat pengeluaran", FORM_EXP(), async (f) => {
        await run(sb.from("expenses").insert(expPayload(f)), "Pengeluaran dicatat");
        await refresh();
      });
    },
    "edit-exp"(el) {
      const e = S.expenses.find((x) => x.id === el.dataset.id);
      openModal("Ubah pengeluaran", FORM_EXP(e) + `<button type="button" class="btn danger sm" data-act="del-exp" data-id="${e.id}">Hapus pengeluaran ini</button>`, async (f) => {
        await run(sb.from("expenses").update(expPayload(f)).eq("id", e.id), "Tersimpan");
        await refresh();
      });
    },
    async "del-exp"(el) {
      if (!confirmDelete("pengeluaran ini")) return;
      await softDelete("expenses", "id", el.dataset.id, nowIso(), "Dipindah ke Sampah");
      closeModal();
      await refresh();
    },
    async "del-inst"(el) {
      if (!confirmDelete("cicilan ini")) return;
      await softDelete("installments", "id", el.dataset.id, nowIso(), "Dipindah ke Sampah");
      closeModal();
      await refresh();
    },
    async "stop-rec"(el) {
      const e = S.recurring.find((x) => x.id === el.dataset.id);
      const ym = el.dataset.ym || S.ym;
      const prev = addMonths(ym, -1);
      if (prev < e.start_month.slice(0, 7)) {
        if (!confirmDelete(`${e.name} (belum ada bulan sebelumnya)`)) return;
        const ts = nowIso();
        await softDelete("recurring_payments", "expense_id", e.id, ts);
        await softDelete("recurring_expenses", "id", e.id, ts, "Dipindah ke Sampah");
      } else {
        if (!confirm(`Hentikan ${e.name} mulai ${monthLabel(ym)}? Bulan-bulan sebelumnya tetap tercatat.`)) return;
        await run(sb.from("recurring_expenses").update({ end_month: `${prev}-01` }).eq("id", e.id), "Rutin dihentikan");
      }
      closeModal();
      await refresh();
    },

    async "open-trash"() {
      const res = await Promise.all(TRASH.map(([t]) => sb.from(t).select("*").not("deleted_at", "is", null).order("deleted_at", { ascending: false })));
      if (res.some((r) => r.error)) { toast("Gagal memuat Sampah. Jalankan ulang supabase/schema.sql", true); return; }
      trashCache = {};
      const rows = [];
      TRASH.forEach(([t, label, fmt], k) => {
        trashCache[t] = res[k].data;
        res[k].data
          .filter((r) => (t !== "installments" || debtById()[r.debt_id]) && (t !== "paylater_charges" || S.plAccounts.some((a) => a.id === r.account_id)) && (t !== "loan_repayments" || S.loans.some((l) => l.id === r.loan_id)))
          .forEach((r) => rows.push({ t, label, text: fmt(r), id: r.id, at: r.deleted_at }));
      });
      rows.sort((a, b) => b.at.localeCompare(a.at));
      openModal("Sampah", rows.length ? `<div class="list">${rows.map((r) => `<div class="item"><div class="grow"><div class="t">${esc(r.text)}</div><div class="d">${r.label} · dihapus ${dateLabel(r.at.slice(0, 10))}</div></div><button class="btn sm" data-act="restore" data-table="${r.t}" data-id="${r.id}">Pulihkan</button></div>`).join("")}</div>` : `<div class="empty">Sampah kosong.</div>`, null);
    },
    async restore(el) {
      const { table, id } = el.dataset;
      const row = trashCache[table].find((r) => r.id === id);
      const children = {
        debts: [["installments", "debt_id"]],
        loans_given: [["loan_repayments", "loan_id"]],
        salary_periods: [["salary_receipts", "period_id"]],
        recurring_expenses: [["recurring_payments", "expense_id"]],
        paylater_accounts: [["paylater_charges", "account_id"], ["paylater_payments", "account_id"]],
      }[table] || [];
      await run(sb.from(table).update({ deleted_at: null }).eq("id", id));
      for (const [ct, col] of children) await run(sb.from(ct).update({ deleted_at: null }).eq(col, id).eq("deleted_at", row.deleted_at));
      closeModal();
      toast("Dipulihkan");
      await refresh();
    },
  });

  function step(dir) {
    if (S.tab === "dashboard" && S.mode === "year") S.year = Math.max(Number(MIN_YM.slice(0, 4)), S.year + dir);
    else S.ym = addMonths(S.ym, dir) < MIN_YM ? MIN_YM : addMonths(S.ym, dir);
    render();
  }

  document.addEventListener("click", (e) => {
    const el = e.target.closest("[data-act]");
    if (!el || !actions[el.dataset.act]) return;
    actions[el.dataset.act](el);
  });

  $("#tabs").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-tab]");
    if (!b) return;
    S.tab = b.dataset.tab;
    render();
    window.scrollTo({ top: 0 });
  });

  $$("[data-eye]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const input = btn.parentElement.querySelector("input");
      const show = input.type === "password";
      input.type = show ? "text" : "password";
      btn.setAttribute("aria-pressed", String(show));
      btn.setAttribute("aria-label", show ? "Sembunyikan kata kunci" : "Tampilkan kata kunci");
      input.focus();
    });
  });

  const applyTheme = (t) => {
    document.documentElement.dataset.theme = t;
    try { localStorage.setItem("theme", t); } catch (_) { /* storage unavailable */ }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = t === "dark" ? "#0f1613" : "#f4f1ea";
  };
  $$("[data-theme-toggle]").forEach((b) => b.addEventListener("click", () => applyTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark")));

  const gateMsg = (t, ok = false) => { const m = $("#gate-msg"); m.textContent = t; m.className = "gate-msg" + (ok ? " ok" : ""); };

  function showGate(mode = "login") {
    $("#app").hidden = true;
    $("#gate").hidden = false;
    $("#gate-form").hidden = mode !== "login";
    $("#reset-form").hidden = mode !== "reset";
    gateMsg("");
    $(mode === "reset" ? "#reset-input" : "#gate-input").focus();
  }

  async function showApp() {
    $("#gate").hidden = true;
    $("#app").hidden = false;
    try { await loadAll(); } catch (_) { /* toasted */ }
    render();
  }

  $("#gate-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const btn = e.target.querySelector("button[type=submit]");
    btn.disabled = true;
    gateMsg("Memeriksa…", true);
    const { error } = await sb.auth.signInWithPassword({ email: CFG.OWNER_EMAIL, password: $("#gate-input").value });
    btn.disabled = false;
    if (error) {
      const isNetwork = !error.status || error.status >= 500;
      gateMsg(isNetwork ? "Tidak bisa terhubung ke server. Periksa internet/VPN/DNS atau coba jaringan lain." : "Kata kunci salah.");
      $("#gate-input").select();
      return;
    }
    $("#gate-input").value = "";
    showApp();
  });

  $("#gate-forgot").addEventListener("click", async () => {
    gateMsg("Mengirim tautan pemulihan…", true);
    const { error } = await sb.auth.resetPasswordForEmail(CFG.OWNER_EMAIL, { redirectTo: location.origin + location.pathname });
    if (error) gateMsg(error.message);
    else gateMsg("Tautan pemulihan dikirim ke email terdaftar. Buka tautan itu dari email Anda.", true);
  });

  $("#reset-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const { error } = await sb.auth.updateUser({ password: $("#reset-input").value });
    if (error) { gateMsg(error.message); return; }
    history.replaceState(null, "", location.pathname);
    $("#reset-input").value = "";
    showApp();
  });

  $("#logout").addEventListener("click", async () => {
    await sb.auth.signOut();
    Object.assign(S, { salary: [], receipts: [], recurring: [], recPayments: [], expenses: [], plAccounts: [], plCharges: [], plPayments: [], categories: [], loans: [], repayments: [], incomes: [], debts: [], inst: [] });
    showGate();
  });

  async function boot() {
    if (!configured) {
      showGate();
      gateMsg("Isi SUPABASE_URL dan SUPABASE_ANON_KEY di js/config.js terlebih dahulu.");
      return;
    }
    const isRecovery = location.hash.includes("type=recovery");
    sb.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") showGate("reset");
    });
    if (isRecovery) { showGate("reset"); return; }
    const { data } = await sb.auth.getSession();
    if (data.session) showApp(); else showGate();
  }

  boot();
})();
