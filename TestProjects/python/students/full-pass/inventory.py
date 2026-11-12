"""Inventory lab: a small store inventory kept in a dict of item name -> {"qty", "price"}."""


def add_item(inventory, name, qty, price):
    """Add qty of an item, or more of one already stocked (keeping its price)."""
    if qty <= 0:
        raise ValueError("qty must be positive")
    if name in inventory:
        inventory[name]["qty"] += qty
    else:
        inventory[name] = {"qty": qty, "price": price}
    return inventory


def remove_item(inventory, name, qty):
    """Remove qty of an item; drop it when none are left. Raises KeyError or ValueError."""
    if name not in inventory:
        raise KeyError(name)
    if qty > inventory[name]["qty"]:
        raise ValueError("not enough %s in stock" % name)
    inventory[name]["qty"] -= qty
    if inventory[name]["qty"] == 0:
        del inventory[name]
    return inventory


def total_value(inventory):
    """Sum of qty * price over every item, rounded to cents."""
    return round(sum(item["qty"] * item["price"] for item in inventory.values()), 2)


def low_stock(inventory, threshold):
    """Names of items with fewer than threshold in stock, sorted A-Z."""
    return sorted(name for name, item in inventory.items() if item["qty"] < threshold)
