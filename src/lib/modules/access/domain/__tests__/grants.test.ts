import {
  type Grant,
  type Subject,
  grantedResourceIds,
  hasResourceAccess,
} from "@/lib/modules/access/domain/grants";
import { describe, expect, it } from "vitest";

const owner: Subject = { userId: "u-owner" };
const other: Subject = { userId: "u-other" };
const admin: Subject = { userId: "u-admin", role: "admin" };
const grouped: Subject = { userId: "u-g", groupIds: ["team-a"] };

const asst = { id: "a1", ownerId: "u-owner" };

const grant = (over: Partial<Grant> = {}): Grant => ({
  id: "g1",
  resourceType: "agent",
  resourceId: "a1",
  principalType: "user",
  principalId: "u-other",
  permission: "use",
  ...over,
});

describe("hasResourceAccess:只有所有者与平台管理员能读、改智能体定义", () => {
  it("owner 恒有权", () => {
    expect(hasResourceAccess(owner, asst)).toBe(true);
  });

  it("admin 恒有权 —— 需能接管无人维护的智能体", () => {
    expect(hasResourceAccess(admin, asst)).toBe(true);
  });

  it("其他人没有 —— 被分享了也没有(分享不授予读、改权限)", () => {
    expect(hasResourceAccess(other, asst)).toBe(false);
    expect(hasResourceAccess(grouped, asst)).toBe(false);
  });
});

describe("grantedResourceIds:分享给我的(本人或我所在的组)", () => {
  it("直接分享给本人的", () => {
    expect(grantedResourceIds(other, [grant()])).toEqual(["a1"]);
  });

  it("分享给组的对组内成员生效,对非成员无效", () => {
    const g = grant({ principalType: "group", principalId: "team-a" });
    expect(grantedResourceIds(grouped, [g])).toEqual(["a1"]);
    expect(grantedResourceIds(other, [g])).toEqual([]);
  });

  it("分享给别人的对本人无效;同一资源多条分享去重", () => {
    expect(grantedResourceIds(owner, [grant()])).toEqual([]);
    const both = [
      grant(),
      grant({ id: "g2", principalType: "group", principalId: "team-a" }),
      grant({ id: "g3", principalId: "u-g" }),
    ];
    expect(grantedResourceIds(grouped, both)).toEqual(["a1"]);
  });

  it("没有群组信息的用户不匹配任何组分享", () => {
    const g = grant({ principalType: "group", principalId: "team-a" });
    expect(grantedResourceIds({ userId: "u-x" }, [g])).toEqual([]);
  });
});
