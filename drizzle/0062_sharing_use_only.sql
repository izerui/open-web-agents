-- 分享改为「把已上架的智能体直接推给指定账号或用户组」,不再授予读写权限:
-- 去掉「公开给所有账号」的记录(全平台使用只走上架审核);其余分享统一标为 use。
DELETE FROM `access_grants` WHERE `principal_type` = '*';--> statement-breakpoint
UPDATE `access_grants` SET `permission` = 'use' WHERE `permission` <> 'use';
