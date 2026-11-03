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
    // Every ACTIVE student in the app, how many of them have no billed invoice yet,
    // and the whole-school headcount the school expects (so gaps are visible).
    enrolled: number;
    unbilled: number;
    expectedPupils: number;
    expected: number;
    collected: number;
    owing: number;
    full: { students: number; collected: number };
    part: { students: number; collected: number; owing: number };
    none: { students: number; owing: number };
  };
}
