CREATE TABLE `platform_settings` (
	`k` varchar(64) NOT NULL,
	`v` text NOT NULL,
	`updated_by` varchar(36) NOT NULL,
	`updated_at` bigint NOT NULL,
	CONSTRAINT `platform_settings_k` PRIMARY KEY(`k`)
);
