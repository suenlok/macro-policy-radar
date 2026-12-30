/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** 构建时默认央行流动性数据源 */
  readonly VITE_DATA_URL?: string;
  /** 构建时默认财政与地方债数据源 */
  readonly VITE_FISCAL_DATA_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
