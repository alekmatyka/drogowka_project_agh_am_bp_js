package util;

import com.fasterxml.jackson.core.JsonGenerator;
import com.fasterxml.jackson.core.JsonToken;
import com.fasterxml.jackson.core.JsonParser;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.locationtech.jts.geom.Coordinate;
import org.locationtech.jts.geom.GeometryFactory;
import org.locationtech.jts.geom.LineString;
import org.locationtech.jts.geom.Point;
import org.locationtech.jts.io.ParseException;
import org.locationtech.jts.io.geojson.GeoJsonReader;
import org.locationtech.jts.io.geojson.GeoJsonWriter;

import java.io.IOException;
import java.util.ArrayList;
import java.util.List;

public class StreetModelPreprocessor {


    private static String readFeatureType(JsonNode node) {
        JsonNode properties = node.get("properties");
        return properties.get("highway").textValue();
    }

    private static String readFeatureId(JsonNode node) {
        JsonNode properties = node.get("properties");
        return properties.get("@id").textValue();
    }


    public static void resolveTrafficLightsDirections(PreProcessingStreetModel model){
        for(PreprocessingTrafficLight light: model.lights()){
            for(LineString way: model.wayLines()){
                Coordinate[] coordinates = way.getCoordinates();
                //szukamy które i dodajemy
                for(int i = 0; i< coordinates.length; i++){
                    if(light.getCoordinate().equals(coordinates[i])){
                        if(i>0){
                            light.addDirection(coordinates[i-1]);
                        }
                        if(i< coordinates.length-1){
                            light.addDirection(coordinates[i+1]);
                        }
                    }
                }
            }
        }
    }

    public static PreProcessingStreetModel parseAndFilterMapData(JsonParser parser, JsonGenerator gen, ObjectMapper mapper) throws IOException, ParseException {
        List<PreprocessingTrafficLight> trafficLightList = new ArrayList<>();
        List<LineString> wayLines = new ArrayList<>();
        GeoJsonReader geoJsonReader = new GeoJsonReader();

        while (true) {
            JsonToken token = parser.nextToken();

            if (token == null) {
                throw new IOException("Unexpected end of JSON input");
            }

            if (token == JsonToken.END_OBJECT) {
                break;
            }

            if (token != JsonToken.FIELD_NAME) {
                throw new IOException(
                        "Expected a field name, but got: " + token
                                + " at " + parser.currentLocation()
                );
            }

            String fieldName = parser.currentName();
            JsonToken valueToken = parser.nextToken();

            if (valueToken == null) {
                throw new IOException(
                        "Missing value for field: " + fieldName
                );
            }

            if ("features".equals(fieldName)
                    && valueToken == JsonToken.START_ARRAY) {

                gen.writeArrayFieldStart("features");

                while (parser.nextToken() != JsonToken.END_ARRAY) {

                    JsonNode feature = mapper.readTree(parser);

                    if (feature == null) {
                        throw new IOException(
                                "Unexpected end inside features array"
                        );
                    }

                    String featureType = readFeatureType(feature);
                    String id = readFeatureId(feature);
                    JsonNode geomNode = feature.get("geometry");
                    //zbieramy linie i światła
                    if (StreetModelBuilder.validHighwayType(featureType)) {
                        gen.writeTree(feature);

                        if ("traffic_signals".equals(featureType)) {
                            Point lightCoords = (Point) geoJsonReader.read(geomNode.toString());
                            trafficLightList.add(new PreprocessingTrafficLight(lightCoords,id));
                        } else {
                            LineString wayLine = (LineString) geoJsonReader.read(geomNode.toString());
                            wayLines.add(wayLine);
                        }
                    }

                }

                gen.writeEndArray();

            } else {
                JsonNode value = mapper.readTree(parser);

                if (value == null) {
                    throw new IOException(
                            "Missing value for field: " + fieldName
                    );
                }
            }
        }

        return new PreProcessingStreetModel(trafficLightList,wayLines);
    }

    public static void writeTrafficLights(PreProcessingStreetModel model, JsonGenerator gen, ObjectMapper mapper) throws IOException {
        GeoJsonWriter geoJsonWriter = new GeoJsonWriter();
        GeometryFactory geometryFactory = new GeometryFactory();

        gen.writeArrayFieldStart("traffic_lights");
        for(PreprocessingTrafficLight light: model.lights()){
            gen.writeStartObject();

            gen.writeStringField("@id",light.getId());
            if(light.getDirections().size()>2){
                gen.writeStringField("type","multiple");
            } else {
                gen.writeStringField("type","single");
            }

            String pointGeometry = geoJsonWriter.write(light.getLoaction());
            gen.writeFieldName("geometry");
            gen.writeTree(mapper.readTree(pointGeometry));

            // wypisujemy kierunki
            gen.writeArrayFieldStart("directions");
            List<Coordinate> directions = light.getDirections();
            for(int i = 0;i< directions.size();i++){
                gen.writeStartObject();
                gen.writeNumberField("dirId",i+1);

                String directionGeometry = geoJsonWriter.write(geometryFactory.createPoint(directions.get(i)));
                gen.writeFieldName("geometry");
                gen.writeTree(mapper.readTree(directionGeometry));

                gen.writeEndObject();
            }

            gen.writeEndArray();

            gen.writeEndObject();
        }


        gen.writeEndArray();
    }


}
