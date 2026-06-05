const $ = (sel, root = document) => root.querySelector(sel);

const state = {
  history: JSON.parse(localStorage.getItem("procalc_history") || "[]"),
  premium: localStorage.getItem("procalc_premium") === "true",
  theme: localStorage.getItem("procalc_theme") || "light",
};

const expressionEl = $("#expression");
const resultEl = $("#result");
const historyList = $("#historyList");
const premiumStatus = $("#premiumStatus");
const premiumCard = $("#premiumCard");

function saveHistoryItem(label, value) {
  const item = {
    label,
    value: String(value),
    time: new Date().toLocaleString(),
  };
  state.history.unshift(item);
  state.history = state.history.slice(0, 20);
  localStorage.setItem("procalc_history", JSON.stringify(state.history));
  renderHistory();
}

function renderHistory() {
  if (!state.history.length) {
    historyList.innerHTML = '<div class="history-empty">No calculations yet.</div>';
    return;
  }

  historyList.innerHTML = state.history
    .map((item) => `
      <article class="history-item">
        <div>
          <strong>${escapeHtml(item.label)}</strong><br>
          <small>${escapeHtml(item.time)}</small>
        </div>
        <div><strong>${escapeHtml(item.value)}</strong></div>
      </article>`)
    .join("");
}

function escapeHtml(text) {
  return String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  localStorage.setItem("procalc_theme", theme);
  $("#themeToggle").textContent = theme === "dark" ? "☀️ Theme" : "🌙 Theme";
  state.theme = theme;
}

function setPremium(enabled) {
  state.premium = enabled;
  localStorage.setItem("procalc_premium", String(enabled));
  premiumStatus.textContent = enabled ? "Premium active" : "Free mode";
  premiumCard.style.opacity = enabled ? "1" : ".97";
  $("#unlockBtn").textContent = enabled ? "Premium Unlocked" : "Unlock Premium";
  $("#unlockBtn").disabled = enabled;
}

function insertText(text) {
  const start = expressionEl.selectionStart ?? expressionEl.value.length;
  const end = expressionEl.selectionEnd ?? expressionEl.value.length;
  const current = expressionEl.value;
  expressionEl.value = current.slice(0, start) + text + current.slice(end);
  const pos = start + text.length;
  expressionEl.setSelectionRange(pos, pos);
  expressionEl.focus();
}

function backspace() {
  const start = expressionEl.selectionStart ?? expressionEl.value.length;
  const end = expressionEl.selectionEnd ?? expressionEl.value.length;
  if (start !== end) {
    insertText("");
    return;
  }
  if (start > 0) {
    expressionEl.value = expressionEl.value.slice(0, start - 1) + expressionEl.value.slice(end);
    const pos = start - 1;
    expressionEl.setSelectionRange(pos, pos);
  }
  expressionEl.focus();
}

function clearExpression() {
  expressionEl.value = "";
  resultEl.textContent = "0";
  expressionEl.focus();
}

function normalizeExpression(exp) {
  return exp
    .replaceAll("×", "*")
    .replaceAll("÷", "/")
    .replaceAll("−", "-")
    .replaceAll("^", "**")
    .replace(/\bpi\b/gi, "PI")
    .replace(/\be\b/g, "E");
}

function factorizeFunctionNames(exp) {
  return exp
    .replace(/\bsin\s*\(/gi, "sin(")
    .replace(/\bcos\s*\(/gi, "cos(")
    .replace(/\btan\s*\(/gi, "tan(")
    .replace(/\blog\s*\(/gi, "log10(")
    .replace(/\bln\s*\(/gi, "log(")
    .replace(/\bsqrt\s*\(/gi, "sqrt(")
    .replace(/\babs\s*\(/gi, "abs(")
    .replace(/\bexp\s*\(/gi, "exp(");
}

function tokenize(expression) {
  const exp = factorizeFunctionNames(normalizeExpression(expression));
  const tokens = [];
  let i = 0;

  const isDigit = (ch) => /[0-9.]/.test(ch);
  const isLetter = (ch) => /[a-zA-Z_]/.test(ch);

  while (i < exp.length) {
    const ch = exp[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }

    if (isDigit(ch) || (ch === "." && isDigit(exp[i + 1] || ""))) {
      let num = ch;
      i += 1;
      while (i < exp.length && isDigit(exp[i])) num += exp[i++];
      tokens.push({ type: "number", value: parseFloat(num) });
      continue;
    }

    if (isLetter(ch)) {
      let word = ch;
      i += 1;
      while (i < exp.length && /[a-zA-Z0-9_]/.test(exp[i])) word += exp[i++];
      tokens.push({ type: "word", value: word });
      continue;
    }

    if ("+-*/(),".includes(ch)) {
      tokens.push({ type: "symbol", value: ch });
      i += 1;
      continue;
    }

    throw new Error(`Invalid character: ${ch}`);
  }

  return tokens;
}

function evaluate(expression) {
  const tokens = tokenize(expression);
  const output = [];
  const ops = [];
  const precedence = { "+": 2, "-": 2, "*": 3, "/": 3, "u-": 4, "^": 5 };
  const rightAssociative = new Set(["^", "u-"]);
  let prev = "start";

  const pushOperator = (op) => {
    while (ops.length) {
      const top = ops[ops.length - 1];
      if (top.type !== "op") break;
      const p1 = precedence[op];
      const p2 = precedence[top.value];
      if ((rightAssociative.has(op) && p1 < p2) || (!rightAssociative.has(op) && p1 <= p2)) {
        output.push(ops.pop());
      } else break;
    }
    ops.push({ type: "op", value: op });
  };

  for (const token of tokens) {
    if (token.type === "number") {
      output.push(token);
      prev = "value";
      continue;
    }

    if (token.type === "word") {
      const lower = token.value.toLowerCase();
      if (lower === "pi") {
        output.push({ type: "number", value: Math.PI });
        prev = "value";
        continue;
      }
      if (lower === "e") {
        output.push({ type: "number", value: Math.E });
        prev = "value";
        continue;
      }
      if (["sin", "cos", "tan", "sqrt", "log", "log10", "abs", "exp"].includes(lower)) {
        ops.push({ type: "fn", value: lower });
        prev = "fn";
        continue;
      }
      throw new Error(`Unknown token: ${token.value}`);
    }

    if (token.type === "symbol") {
      const ch = token.value;
      if (ch === "(") {
        ops.push({ type: "paren", value: ch });
        prev = "leftParen";
      } else if (ch === ")") {
        while (ops.length && ops[ops.length - 1].value !== "(") output.push(ops.pop());
        if (!ops.length) throw new Error("Mismatched parentheses");
        ops.pop();
        if (ops.length && ops[ops.length - 1].type === "fn") output.push(ops.pop());
        prev = "value";
      } else if (ch === ",") {
        while (ops.length && ops[ops.length - 1].value !== "(") output.push(ops.pop());
        if (!ops.length) throw new Error("Misplaced comma");
        prev = "comma";
      } else {
        const unary = ch === "-" && (prev === "start" || prev === "leftParen" || prev === "op" || prev === "comma" || prev === "fn");
        pushOperator(unary ? "u-" : ch);
        prev = "op";
      }
    }
  }

  while (ops.length) {
    const op = ops.pop();
    if (op.value === "(") throw new Error("Mismatched parentheses");
    output.push(op);
  }

  const stack = [];
  for (const token of output) {
    if (token.type === "number") {
      stack.push(token.value);
      continue;
    }
    if (token.type === "op") {
      if (token.value === "u-") {
        if (!stack.length) throw new Error("Invalid expression");
        stack.push(-stack.pop());
        continue;
      }
      const b = stack.pop();
      const a = stack.pop();
      if (a === undefined || b === undefined) throw new Error("Invalid expression");
      switch (token.value) {
        case "+": stack.push(a + b); break;
        case "-": stack.push(a - b); break;
        case "*": stack.push(a * b); break;
        case "/": stack.push(b === 0 ? NaN : a / b); break;
        case "^": stack.push(Math.pow(a, b)); break;
        default: throw new Error("Unsupported operator");
      }
      continue;
    }
    if (token.type === "fn") {
      const a = stack.pop();
      if (a === undefined) throw new Error("Invalid expression");
      switch (token.value) {
        case "sin": stack.push(Math.sin((a * Math.PI) / 180)); break;
        case "cos": stack.push(Math.cos((a * Math.PI) / 180)); break;
        case "tan": stack.push(Math.tan((a * Math.PI) / 180)); break;
        case "sqrt": stack.push(Math.sqrt(a)); break;
        case "log": stack.push(Math.log(a)); break;
        case "log10": stack.push(Math.log10(a)); break;
        case "abs": stack.push(Math.abs(a)); break;
        case "exp": stack.push(Math.exp(a)); break;
        default: throw new Error("Unsupported function");
      }
    }
  }

  if (stack.length !== 1) throw new Error("Invalid expression");
  const value = stack[0];
  if (!Number.isFinite(value)) throw new Error("Math error");
  return value;
}

function formatNumber(num) {
  if (!Number.isFinite(num)) return "Error";
  const abs = Math.abs(num);
  if (abs !== 0 && (abs >= 1e12 || abs < 1e-9)) return num.toExponential(10).replace(/\.?0+e/, "e");
  return parseFloat(num.toFixed(10)).toString();
}

function calculateExpression() {
  const exp = expressionEl.value.trim();
  if (!exp) {
    resultEl.textContent = "0";
    return;
  }
  try {
    const value = evaluate(exp);
    const formatted = formatNumber(value);
    resultEl.textContent = formatted;
    saveHistoryItem(exp, formatted);
  } catch {
    resultEl.textContent = "Error";
  }
}

function gstCalc() {
  const amount = parseFloat($("#taxAmount").value);
  const rate = parseFloat($("#taxRate").value);
  if (!Number.isFinite(amount) || !Number.isFinite(rate)) {
    $("#taxResult").textContent = "Enter valid amount and GST rate.";
    return;
  }
  const tax = amount * rate / 100;
  const total = amount + tax;
  $("#taxResult").textContent = `GST: ${formatNumber(tax)} | Total: ${formatNumber(total)}`;
  saveHistoryItem("GST", `Tax ${formatNumber(tax)} | Total ${formatNumber(total)}`);
}

function emiCalc() {
  const principal = parseFloat($("#loanAmount").value);
  const annualRate = parseFloat($("#interestRate").value);
  const months = parseInt($("#loanMonths").value, 10);
  if (![principal, annualRate, months].every(Number.isFinite) || principal <= 0 || months <= 0) {
    $("#emiResult").textContent = "Enter valid loan amount, interest rate, and months.";
    return;
  }
  const monthlyRate = annualRate / 12 / 100;
  let emi;
  if (monthlyRate === 0) emi = principal / months;
  else emi = principal * monthlyRate * Math.pow(1 + monthlyRate, months) / (Math.pow(1 + monthlyRate, months) - 1);
  const totalPayable = emi * months;
  const interest = totalPayable - principal;
  $("#emiResult").textContent = `EMI: ${formatNumber(emi)} | Interest: ${formatNumber(interest)} | Total: ${formatNumber(totalPayable)}`;
  saveHistoryItem("EMI", `EMI ${formatNumber(emi)}`);
}

function percentCalc() {
  const part = parseFloat($("#partValue").value);
  const whole = parseFloat($("#wholeValue").value);
  if (![part, whole].every(Number.isFinite) || whole === 0) {
    $("#percentResult").textContent = "Enter valid values and make sure whole is not zero.";
    return;
  }
  const percent = (part / whole) * 100;
  $("#percentResult").textContent = `${formatNumber(percent)}%`;
  saveHistoryItem("Percentage", `${formatNumber(percent)}%`);
}

function attendanceCalc() {
  const attended = parseFloat($("#attendedClasses").value);
  const total = parseFloat($("#totalClasses").value);
  if (![attended, total].every(Number.isFinite) || total === 0 || attended < 0 || total < 0) {
    $("#attendanceResult").textContent = "Enter valid class counts.";
    return;
  }
  const percent = (attended / total) * 100;
  $("#attendanceResult").textContent = `${formatNumber(percent)}% attendance`;
  saveHistoryItem("Attendance", `${formatNumber(percent)}%`);
}

function togglePremium() {
  setPremium(!state.premium);
  if (state.premium) saveHistoryItem("Premium", "Unlocked demo premium");
}

function copyResult() {
  const text = resultEl.textContent || "0";
  navigator.clipboard?.writeText(text).then(() => {
    $("#copyBtn").textContent = "Copied!";
    setTimeout(() => ($("#copyBtn").textContent = "Copy"), 1200);
  }).catch(() => {});
}

function clearHistory() {
  state.history = [];
  localStorage.setItem("procalc_history", JSON.stringify([]));
  renderHistory();
}

document.addEventListener("click", (e) => {
  const btn = e.target.closest("button[data-action]");
  if (!btn) return;
  const action = btn.dataset.action;
  const value = btn.dataset.value || "";
  if (action === "insert") insertText(value);
  if (action === "clear") clearExpression();
  if (action === "backspace") backspace();
  if (action === "calculate") calculateExpression();
});

$("#themeToggle").addEventListener("click", () => setTheme(state.theme === "dark" ? "light" : "dark"));
$("#premiumToggle").addEventListener("click", togglePremium);
$("#unlockBtn").addEventListener("click", togglePremium);
$("#taxBtn").addEventListener("click", gstCalc);
$("#emiBtn").addEventListener("click", emiCalc);
$("#percentBtn").addEventListener("click", percentCalc);
$("#attendanceBtn").addEventListener("click", attendanceCalc);
$("#copyBtn").addEventListener("click", copyResult);
$("#clearHistoryBtn").addEventListener("click", clearHistory);

expressionEl.addEventListener("keydown", (e) => {
  if (e.key === "Enter") { e.preventDefault(); calculateExpression(); }
  else if (e.key === "Escape") { e.preventDefault(); clearExpression(); }
});

setTheme(state.theme);
setPremium(state.premium);
renderHistory();
