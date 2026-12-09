import type { ExportOption } from "@/components/ui/export-menu";

/** Os formatos oferecidos no "Exportar" de uma lista, com os filtros da tela na URL. */
export function exportOptions(basePath: string, search: string): ExportOption[] {
  return [
    {
      description: "Valores e datas prontos para somar, com filtro e total.",
      href: `${basePath}/exportar.xlsx${search}`,
      icon: "table",
      label: "Planilha do Excel (.xlsx)",
    },
    {
      description: "Texto simples, para importar em outro sistema.",
      href: `${basePath}/exportar.csv${search}`,
      icon: "file",
      label: "CSV (.csv)",
    },
  ];
}
