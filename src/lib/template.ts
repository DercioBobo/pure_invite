// "Descarregar modelo Excel": a ready-to-fill guest list that imports without any mapping.
import * as XLSX from "xlsx";

export const TEMPLATE_COLUMNS = ["Nome", "Mesa", "Nr de convidados", "Telefone", "Email", "Mensagem"];

const EXAMPLES = [
  ["Ana Machava", "1", "1", "84 123 4567", "ana@exemplo.com", ""],
  ["João e Marta Silva", "2", "", "+258 82 765 4321", "", "Obrigado por fazerem parte deste dia"],
  ["Família Mondlane", "Mesa das Rosas", "5", "", "", ""],
];

const HELP: string[][] = [
  ["Como preencher a lista de convidados"],
  [""],
  ["1. Escreva um convite por linha na folha «Convidados». Apague as linhas de exemplo."],
  ["2. «Nome» é o único obrigatório: é o texto que aparece no convite (pode ser um casal ou uma família)."],
  ["3. «Mesa» aceita números (4) ou nomes (Mesa das Rosas). No editor pode juntar «Mesa » antes do número."],
  ["4. «Nr de convidados» é para quantas pessoas vale o convite, contando com o convidado: só números (1, 2, 5). Se ficar vazio, conta-se pelo nome: «João e Maria» são 2, «Família Bobo» são 2, «Ana, Rui e Eva» são 3."],
  ["5. «Telefone» serve para enviar o convite por WhatsApp. Números de Moçambique podem ir sem +258."],
  ["6. «Email» e «Mensagem» são opcionais. Pode apagar colunas que não usar, ou acrescentar outras."],
  ["7. Mantenha a primeira linha com os títulos das colunas."],
  [""],
  ["Depois, no Pure Invite: Convidados → Importar Excel / CSV."],
];

export function guestTemplateWorkbook(): Uint8Array {
  const wb = XLSX.utils.book_new();
  const list = XLSX.utils.aoa_to_sheet([TEMPLATE_COLUMNS, ...EXAMPLES]);
  list["!cols"] = [{ wch: 28 }, { wch: 16 }, { wch: 18 }, { wch: 18 }, { wch: 24 }, { wch: 40 }];
  XLSX.utils.book_append_sheet(wb, list, "Convidados");
  const help = XLSX.utils.aoa_to_sheet(HELP);
  help["!cols"] = [{ wch: 100 }];
  XLSX.utils.book_append_sheet(wb, help, "Como preencher");
  return new Uint8Array(XLSX.write(wb, { type: "array", bookType: "xlsx" }));
}

/** Browser: saves a file the user can open. */
export function downloadBytes(bytes: Uint8Array, fileName: string, mime: string) {
  const url = URL.createObjectURL(new Blob([bytes.slice()], { type: mime }));
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
