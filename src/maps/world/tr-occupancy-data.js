// Kept in a separate lazy chunk so a route outside Türkiye never downloads the grid.
const data=globalThis.__GK_TR_COVERAGE__;
export default data&&JSON.parse(data);
