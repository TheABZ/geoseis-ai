"""Plot geometry for the regularly sampled acoustic benchmark."""


def sample_extent(x, y):
    """Return imshow edges so sample centers lie at x and downward-increasing y."""
    half_x = (x[1] - x[0]) / 2
    half_y = (y[1] - y[0]) / 2
    return (x[0] - half_x, x[-1] + half_x, y[-1] + half_y, y[0] - half_y)
