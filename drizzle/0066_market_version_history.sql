ALTER TABLE `agent_versions` ADD `was_listed` int DEFAULT 0 NOT NULL;--> statement-breakpoint
UPDATE agent_versions v
SET v.was_listed = 1
WHERE EXISTS (SELECT 1 FROM agents a WHERE a.id = v.agent_id AND a.market_listed = 1 AND a.market_version = v.version)
   OR EXISTS (SELECT 1 FROM market_listing_requests r WHERE r.agent_id = v.agent_id AND r.version = v.version AND r.status = 'approved');
