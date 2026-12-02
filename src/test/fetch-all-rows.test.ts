import { describe, expect, it, vi } from "vitest";

import { fetchAllRows, postgrestPageSize } from "@/lib/supabase/fetch-all-rows";

describe("leitura completa de listas de apoio", () => {
  it("pede páginas de 1.000 até a última vir incompleta", async () => {
    const total = postgrestPageSize * 2 + 3;
    const page = vi.fn(async (from: number, to: number) => ({
      data: Array.from(
        { length: Math.max(0, Math.min(to, total - 1) - from + 1) },
        (_, i) => from + i,
      ),
      error: null,
    }));

    const { data, error } = await fetchAllRows(page);

    expect(error).toBeNull();
    expect(data).toHaveLength(total);
    expect(page.mock.calls).toEqual([
      [0, 999],
      [1000, 1999],
      [2000, 2999],
    ]);
  });

  it("devolve o erro do banco sem fingir que a lista acabou", async () => {
    const failure = { message: "indisponível" };
    const page = vi
      .fn()
      .mockResolvedValueOnce({ data: Array(postgrestPageSize).fill(1), error: null })
      .mockResolvedValueOnce({ data: null, error: failure });

    const result = await fetchAllRows(page);

    expect(result.error).toBe(failure);
  });
});
