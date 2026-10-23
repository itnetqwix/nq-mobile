export function flattenFriendClips(grouped: any[] | undefined): any[] {
  return (grouped ?? []).flatMap((category: any) =>
    (category.subcategories ?? []).flatMap((sub: any) =>
      (sub.clips ?? []).map((clip: any) => ({
        ...clip,
        categoryName: category.categoryName,
        subcategoryName: sub.subcategoryName,
      }))
    )
  );
}

export function flattenFriendGamePlans(grouped: any[] | undefined): any[] {
  return (grouped ?? []).flatMap((group: any) =>
    (group.report ?? []).map((item: any) => ({ ...item, groupDate: group._id }))
  );
}
