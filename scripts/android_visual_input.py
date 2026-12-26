"""Helpers for distinguishing a typed Android input from its placeholder."""


def editable_control(tree, test_id):
    """React Native publishes testID as a resource ID on Android, not draft text."""
    for node in tree.iter("node"):
        resource = node.get("resource-id", "")
        if node.get("class") == "android.widget.EditText" and (
            resource == test_id or resource.endswith(":id/" + test_id)
        ):
            return node
    return None


def has_visible_dark_text(before, after):
    """Require changed bright glyphs in the same mostly dark native field crop."""
    if not after or len(before) != len(after):
        return False
    dark = sum(max(rgb) <= 70 for rgb in after)
    light = sum(min(rgb) >= 205 for rgb in after)
    changed_light = sum(min(now) >= 205 and min(prior) < 190 for prior, now in zip(before, after))
    return dark >= len(after) * .70 and 15 <= light < len(after) * .22 and changed_light >= 15
