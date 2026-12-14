// Page/pageSize pagination for list endpoints. Defaults keep responses small.
export function parsePagination(query, { defaultSize = 25, maxSize = 200 } = {}) {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const pageSize = Math.min(maxSize, Math.max(1, Number.parseInt(query.pageSize, 10) || defaultSize));
  return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize };
}

export function paginate(items, query, opts) {
  const p = parsePagination(query, opts);
  return {
    data: items.slice(p.skip, p.skip + p.take),
    pagination: { page: p.page, pageSize: p.pageSize, total: items.length, totalPages: Math.max(1, Math.ceil(items.length / p.pageSize)) },
  };
}

export function pageMeta(total, p) {
  return { page: p.page, pageSize: p.pageSize, total, totalPages: Math.max(1, Math.ceil(total / p.pageSize)) };
}
