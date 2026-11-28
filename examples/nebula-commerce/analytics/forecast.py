from .metrics import compute_moving_average, conversion_rate


def forecast_revenue(daily_sales, sessions):
    smoothed = compute_moving_average(daily_sales, window=5)
    latest = smoothed[-1] if smoothed else 0.0
    conv = conversion_rate(len(daily_sales), sessions)
    return {
        "projected_daily": round(latest * 1.08, 2),
        "conversion_pct": conv,
    }
