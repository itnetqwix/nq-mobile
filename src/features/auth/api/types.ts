export type LoginResponse = {
  msg?: string;
  result?: {
    data?: {
      access_token?: string;
      account_type?: string;
    };
  };
};

export type SignUpAvailabilityDay = {
  day: string;
  slots: Array<{ start_time: string; end_time: string }>;
};

export type SignUpPayload = {
  fullname: string;
  email: string;
  password: string;
  mobile_no?: string;
  account_type: string;
  /** YYYY-MM-DD — required; trainer 15+ / trainee 13+ */
  date_of_birth: string;
  category?: string | null;
  tcpa?: boolean;
  /** Required: user accepted Terms & Conditions and Privacy Policy. */
  accepted_terms_and_privacy: boolean;
  isGoogleRegister?: boolean;
  isAppleRegister?: boolean;
  sso_signup_token?: string;
  /** Shareable code from invite link (e.g. NQABC123). */
  referral_code?: string;
  /** Click id from a partner short link; only sent with the partner code it was issued for. */
  affiliate_click_id?: string;
  /** Legacy inviter user id from ?ref= */
  referrer_id?: string;
  /**
   * Expert application: when true, backend requires about + rate + weekly slots
   * so admin Confirm can succeed without a post-signup profile chase.
   */
  application_complete?: boolean;
  about?: string;
  hourly_rate?: number;
  time_zone?: string;
  available_slots?: SignUpAvailabilityDay[];
};

export type MasterRow = {
  category?: string[];
  /** Sports tips shown on loaders — updatable in Mongo without an app release. */
  loader_tips?: string[];
  loaderTips?: string[];
  [key: string]: unknown;
};
