package DataModel;

import java.util.Map;

public record LightArrivals(String id, Map<Integer, Integer> arrivals) {
}
