package util;

import org.locationtech.jts.geom.LineString;

import java.util.List;

public record PreProcessingStreetModel(List<PreprocessingTrafficLight> lights, List<LineString> wayLines) {
}
