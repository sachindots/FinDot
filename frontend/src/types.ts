export interface Holding {
  id: number;
  instrument: string;
  symbol: string;
  series: string;
  yahoo_symbol: string;
  company_name: string;
  sector: string;
  industry: string;
  qty: number;
  avg_price: number;
  snapshot_ltp: number;
  ltp: number;
  invested_value: number;
  current_value: number;
  net_pnl: number;
  net_chg_pct: number;
  day_pnl: number;
  day_chg_pct: number;
  since_snapshot_pnl: number;
  week52_high: number | null;
  week52_low: number | null;
  drawdown_from_52w_pct: number | null;
  pe_ratio: number | null;
  market_cap: number | null;
  volume: number | null;
  purchase_date: string | null;
  notes: string;
  weight_pct: number;
  triage_status: string;
  triage_reason: string;
  quote_source: string;
  quote_fetched_at: string | null;
}

export interface SectorSummary {
  sector: string;
  count: number;
  invested: number;
  current_value: number;
  net_pnl: number;
  weight_pct: number;
  net_chg_pct: number;
}

export interface BenchmarkQuote {
  symbol: string;
  name: string;
  ltp: number;
  prev_close: number;
  day_change: number;
  day_change_pct: number;
  week52_high: number | null;
  week52_low: number | null;
  fetched_at: string;
}

export interface PortfolioSummary {
  kpis: {
    holdings_count: number;
    winners_count: number;
    losers_count: number;
    total_invested: number;
    total_current_value: number;
    unrealized_pnl: number;
    unrealized_pnl_pct: number;
    day_pnl: number;
    day_pnl_pct: number;
    since_snapshot_delta: number;
    realized_pnl: number;
    realized_st_pnl: number;
    realized_lt_pnl: number;
    total_charges: number;
    combined_all_time_pnl: number;
  };
  benchmark: BenchmarkQuote | null;
  sectors: SectorSummary[];
  top_winners: Holding[];
  top_losers: Holding[];
  meta: Record<string, string>;
}

export interface LaggardsData {
  summary: {
    critical_count: number;
    review_count: number;
    watch_count: number;
    deep_drawdown_count: number;
    total_loser_drag: number;
    total_winner_gain: number;
    tiny_tail_count: number;
  };
  critical: Holding[];
  review: Holding[];
  deep_drawdown: Holding[];
  concentration_heavy: Holding[];
  tiny_tail: Holding[];
}

export interface RealizedData {
  summary: {
    total_trades: number;
    unique_scrips: number;
    total_pl: number;
    st_pl: number;
    lt_pl: number;
    win_trades: number;
    loss_trades: number;
    win_rate_pct: number;
    avg_holding_days: number;
    total_charges: number;
  };
  charges: { charge_type: string; amount: number }[];
  yearly: { year: string; total_pl: number; st_pl: number; lt_pl: number; trades: number }[];
  top_winners: { scrip_name: string; total_pl: number; trades: number; buy_value: number; sell_value: number }[];
  top_losers: { scrip_name: string; total_pl: number; trades: number; buy_value: number; sell_value: number }[];
  trades: {
    id: number;
    scrip_name: string;
    isin: string;
    qty: number;
    buy_date: string | null;
    sell_date: string | null;
    buy_avg_rate: number;
    sell_avg_rate: number;
    buy_value: number;
    sell_value: number;
    lt_pl: number;
    st_pl: number;
    total_pl: number;
    holding_days: number | null;
  }[];
}

export interface QuantMetrics {
  annualized_return_pct: number;
  benchmark_return_pct: number;
  annualized_volatility_pct: number;
  benchmark_volatility_pct: number;
  sharpe_ratio: number;
  sortino_ratio: number;
  beta: number;
  alpha_pct: number;
  max_drawdown_pct: number;
  benchmark_max_drawdown_pct: number;
  var_95_1d_pct: number;
  var_95_1d_inr: number;
  cvar_95_1d_pct: number;
  var_95_1m_inr: number;
  trading_days: number;
}

export interface ScorecardItem {
  symbol: string;
  instrument: string;
  sector: string;
  weight_pct: number;
  ltp: number;
  net_chg_pct: number;
  net_pnl: number;
  sma50: number | null;
  sma200: number | null;
  trend_regime: string;
  rsi14: number | null;
  ret_6m_pct: number | null;
  rel_strength_6m: number | null;
  beta: number | null;
  ann_volatility_pct: number | null;
  health_score: number;
  quadrant: string;
}

export interface QuantOverview {
  empty?: boolean;
  metrics: QuantMetrics;
  equity_curve: {
    date: string;
    portfolio: number;
    nifty50: number;
    portfolio_dd: number;
    nifty50_dd: number;
  }[];
  correlation: {
    avg_pairwise_correlation: number;
    high_risk_pairs: {
      stock_a: string;
      stock_b: string;
      correlation: number;
      combined_weight_pct: number;
    }[];
  };
  scorecard: ScorecardItem[];
}

export interface BehavioralForensics {
  empty?: boolean;
  edge: {
    profit_factor: number;
    expectancy_inr: number;
    avg_win_inr: number;
    avg_loss_inr: number;
    payoff_ratio: number;
    gross_profit: number;
    gross_loss: number;
    max_win_streak: number;
    max_loss_streak: number;
  };
  disposition: {
    avg_win_hold_days: number;
    avg_loss_hold_days: number;
    disposition_ratio: number;
    verdict: string;
  };
  horizon_buckets: {
    bucket: string;
    trades: number;
    win_rate_pct: number;
    total_pl: number;
    avg_pl: number;
  }[];
  cumulative_monthly: {
    month: string;
    monthly_pl: number;
    cumulative_pl: number;
  }[];
  tax_harvesting: {
    realized_stcg_pool: number;
    stcg_tax_rate_pct: number;
    total_harvestable_loss: number;
    max_est_tax_saving: number;
    candidates: {
      symbol: string;
      sector: string;
      invested_value: number;
      current_value: number;
      unrealized_loss: number;
      loss_pct: number;
      est_tax_saving_stcg: number;
      drawdown_from_52w_pct: number | null;
    }[];
  };
}

export interface SimulationResult {
  excluded_count: number;
  kept_count: number;
  freed_capital_inr: number;
  freed_weight_pct: number;
  reallocate_to: string;
  before: QuantMetrics;
  after: QuantMetrics;
  deltas: {
    return_pct: number;
    volatility_pct: number;
    sharpe_ratio: number;
    beta: number;
    max_drawdown_pct: number;
  };
}

export interface AuthUser {
  id: number;
  email: string;
  name: string;
  broker_name: string;
  experience_level: string;
  is_demo: number;
}

export interface UserSettings {
  ai_provider: string;
  ai_base_url: string;
  ai_model: string;
  has_ai_key: boolean;
  has_iifl_interactive: boolean;
  has_iifl_market: boolean;
}

export interface MarketIndex {
  symbol: string;
  name: string;
  description: string;
  ltp: number;
  prev_close: number;
  day_change: number;
  day_change_pct: number;
  fetched_at: string;
}

export interface MarketPulse {
  indices: MarketIndex[];
  mood: {
    label: string;
    color: string;
    guidance: string;
    vix: number | null;
  };
  fetched_at: string;
}

export interface StockExplore {
  found: boolean;
  symbol: string;
  yahoo_symbol?: string;
  company_name?: string;
  sector?: string;
  industry?: string;
  ltp?: number;
  day_change_pct?: number;
  week52_high?: number | null;
  week52_low?: number | null;
  position_52w_pct?: number;
  drawdown_from_52w_pct?: number | null;
  sma50?: number | null;
  sma200?: number | null;
  rsi14?: number | null;
  ann_volatility_pct?: number | null;
  ret_6m_pct?: number | null;
  pe_ratio?: number | null;
  market_cap?: number | null;
  trend_regime?: string;
  plain_english_summary?: string;
  history?: { date: string; close: number }[];
  error?: string;
}

export interface WatchlistItem {
  id: number;
  symbol: string;
  yahoo_symbol: string;
  added_price: number | null;
  thesis_note: string;
  ltp: number | null;
  day_change_pct: number | null;
  sector: string | null;
  drawdown_from_52w_pct: number | null;
  created_at: string;
}

export interface InsightItem {
  id: number;
  insight_key: string;
  category: string;
  severity: string;
  title: string;
  body: string;
  linked_symbols: string[];
  linked_lesson_id: string | null;
  is_read: number;
  created_at: string;
}

export interface QuizQuestion {
  question: string;
  options: string[];
  correct_index: number;
  explanation: string;
}

export interface LessonItem {
  id: string;
  track: string;
  track_label: string;
  title: string;
  read_time_min: number;
  difficulty: string;
  summary: string;
  core_concept: string;
  indian_example: string;
  checklist: string[];
  quiz: QuizQuestion[];
  status: string;
  quiz_score: number;
  recommended: boolean;
  recommendation_reason: string | null;
}

export interface LessonsPayload {
  total_lessons: number;
  completed_count: number;
  completion_pct: number;
  recommended_count: number;
  lessons: LessonItem[];
}

export interface DailyBrief {
  has_holdings: boolean;
  market_pulse: MarketPulse;
  portfolio_snapshot: {
    holdings_count: number;
    invested: number;
    current_value: number;
    net_pnl: number;
    net_chg_pct: number;
    day_pnl: number;
    day_chg_pct: number;
    top_gainers_today: { symbol: string; ltp: number; day_chg_pct: number; net_chg_pct: number }[];
    top_losers_today: { symbol: string; ltp: number; day_chg_pct: number; net_chg_pct: number }[];
  };
  insights: InsightItem[];
  unread_insights_count: number;
  lesson_of_day: LessonItem | null;
  learning_progress: {
    completed_count: number;
    total_lessons: number;
    completion_pct: number;
  };
}

export interface GraphGuide {
  title: string;
  what_it_measures: string;
  how_to_read: string;
  healthy_sign: string;
  warning_sign: string;
  related_lesson_id: string;
}

export interface GraphInsight {
  headline: string;
  key_observations: string[];
  beginner_takeaway: string;
  review_checklist: string[];
  related_lesson_id: string;
  provider_used: string;
  disclaimer: string;
  cached?: boolean;
}

export interface ImportPreview {
  detected_broker: string;
  headers: string[];
  suggested_map: Record<string, string>;
  total_rows: number;
  preview_rows: Record<string, unknown>[];
}

export interface CourseSection {
  heading: string;
  paragraphs: string[];
  bullets?: string[];
}

export interface CourseFormulaBox {
  label: string;
  formula: string;
  example: string;
}

export interface CourseChapter {
  id: string;
  module_id: string;
  chapter_number: number;
  title: string;
  read_time_min: number;
  level: string;
  summary: string;
  sections: CourseSection[];
  formula_box?: CourseFormulaBox;
  indian_example: string;
  common_trap: string;
  key_takeaways: string[];
  quiz: QuizQuestion[];
  status: string;
  quiz_score: number;
  completed_at: string | null;
}

export interface CourseModule {
  id: string;
  number: number;
  title: string;
  subtitle: string;
  completed_count: number;
  total_count: number;
  chapters: CourseChapter[];
}

export interface CoursePayload {
  total_chapters: number;
  completed_count: number;
  completion_pct: number;
  modules: CourseModule[];
}
