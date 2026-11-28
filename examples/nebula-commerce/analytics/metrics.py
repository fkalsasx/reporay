def compute_moving_average(values, window=3):
    if not values or window <= 0:
        return []
    result = []
    for idx in range(len(values)):
        start = max(0, idx - window + 1)
        chunk = values[start : idx + 1]
        result.append(round(sum(chunk) / len(chunk), 2))
    return result


def conversion_rate(orders, sessions):
    if sessions <= 0:
        return 0.0
    return round((orders / sessions) * 100.0, 2)
