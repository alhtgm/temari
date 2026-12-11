"use client";

/** ブラウザの印刷画面を開くボタン（印刷した紙には出さない）。 */
export function PrintButton() {
  return (
    <button
      type="button"
      onClick={() => window.print()}
      className="rounded-xl bg-primary px-4 py-2 text-sm font-bold text-white hover:opacity-90 print:hidden"
    >
      🖨 印刷する
    </button>
  );
}
