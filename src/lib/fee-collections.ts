export interface CollectionPeriod {
  total: number;
  count: number;
}

export interface CollectionRow {
  label: string;
  total: number;
  count: number;
  current: boolean;
}

export interface CollectionSummary {
  termName: string | null;
  periods: {
    today: CollectionPeriod;
    yesterday: CollectionPeriod;
    thisWeek: CollectionPeriod;
    lastWeek: CollectionPeriod;
    thisMonth: CollectionPeriod;
    lastMonth: CollectionPeriod;
    thisTerm: CollectionPeriod | null;
    allTime: CollectionPeriod;
  };
  daily: CollectionRow[];
  weekly: CollectionRow[];
  monthly: CollectionRow[];
  pie: {
    // Headcount of every ACTIVE pupil, split so it always adds up to `enrolled`
    // (pupils with no invoice yet are counted separately, not dropped).
    pupils: { enrolled: number; full: number; part: number; none: number; unbilled: number; scholarship: number };
    expected: number;
    collected: number;
    owing: number;
    full: { students: number; collected: number };
    part: { students: number; collected: number; owing: number };
    none: { students: number; owing: number };
  };
}
