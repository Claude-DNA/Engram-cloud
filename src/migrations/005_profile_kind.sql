ALTER TABLE persons ADD COLUMN profile_kind TEXT NOT NULL DEFAULT 'human' CHECK(profile_kind IN ('human','ai'));
