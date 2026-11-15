"""Inventory lab, half done: adding works, the rest has gaps (expected 4 of 8 tests)."""


def add_item(inventory, name, qty, price):
    if qty <= 0:
        raise ValueError("qty must be positive")
    if name in inventory:
        inventory[name]["qty"] += qty
    else:
        inventory[name] = {"qty": qty, "price": price}
    return inventory


def remove_item(inventory, name, qty):
    # Forgets to check stock, and leaves items at 0 instead of removing them
    inventory[name]["qty"] -= qty
    return inventory


def total_value(inventory):
    # Adds up prices but forgets to multiply by quantity
    return sum(item["price"] for item in inventory.values())


def low_stock(inventory, threshold):
    # Not sorted
    return [name for name, item in inventory.items() if item["qty"] < threshold]
