package StreetrDemo.util;

import com.fasterxml.jackson.core.JsonGenerator;
import com.fasterxml.jackson.core.JsonParser;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.locationtech.jts.geom.Coordinate;
import org.locationtech.jts.geom.GeometryFactory;
import org.locationtech.jts.geom.LineString;
import util.PreProcessingStreetModel;
import util.PreprocessingTrafficLight;
import util.StreetModelPreprocessor;

import java.io.IOException;
import java.io.InputStream;
import java.io.StringWriter;
import java.util.List;

import static org.junit.jupiter.api.Assertions.*;

public class StreetModelPreprocessorTest {

    private final ObjectMapper mapper = new ObjectMapper();
    private final GeometryFactory factory = new GeometryFactory();

    private record Result(PreProcessingStreetModel model, JsonNode output) {
    }

    private Result preprocess(JsonParser parser) throws Exception {
        StringWriter writer = new StringWriter();
        JsonGenerator generator = mapper.getFactory().createGenerator(writer);
        parser.nextToken();
        generator.writeStartObject();

        PreProcessingStreetModel model = StreetModelPreprocessor.parseAndFilterMapData(parser, generator, mapper);
        StreetModelPreprocessor.resolveTrafficLightsDirections(model);
        StreetModelPreprocessor.writeTrafficLights(model, generator, mapper);

        generator.writeEndObject();
        generator.close();
        return new Result(model, mapper.readTree(writer.toString()));
    }

    private Result preprocessCross() throws Exception {
        try (InputStream input = getClass().getClassLoader().getResourceAsStream("util/cross.geojson")) {
            return preprocess(mapper.getFactory().createParser(input));
        }
    }

    private static JsonNode lightOption(JsonNode output, String id) {
        for (JsonNode option : output.get("traffic_lights")) {
            if (id.equals(option.get("@id").textValue())) return option;
        }
        throw new AssertionError("missing light " + id);
    }

    @Test
    void keepsOnlyDrivableFeatures() throws Exception {
        Result result = preprocessCross();

        JsonNode features = result.output().get("features");
        assertEquals(5, features.size());
        for (JsonNode feature : features) {
            assertNotEquals("footway", feature.get("properties").get("highway").textValue());
        }
    }

    @Test
    void dropsOtherTopLevelKeys() throws Exception {
        Result result = preprocessCross();

        assertNull(result.output().get("type"));
        assertNull(result.output().get("entry_nodes"));
        assertNull(result.output().get("events"));
    }

    @Test
    void collectsLightsAndWayLines() throws Exception {
        Result result = preprocessCross();

        assertEquals(2, result.model().lights().size());
        assertEquals(3, result.model().wayLines().size());
        assertEquals("node/1", result.model().lights().get(0).getId());
    }

    @Test
    void lightGetsEveryNeighbouringVertexAsDirection() throws Exception {
        Result result = preprocessCross();

        List<Coordinate> directions = result.model().lights().get(0).getDirections();
        assertEquals(
                List.of(
                        new Coordinate(19.92, 50.061),
                        new Coordinate(19.92, 50.059),
                        new Coordinate(19.919, 50.06),
                        new Coordinate(19.921, 50.06)
                ),
                directions
        );
    }

    @Test
    void writesLightKindFromDirectionCount() throws Exception {
        Result result = preprocessCross();

        assertEquals("multiple", lightOption(result.output(), "node/1").get("type").textValue());
        assertEquals("single", lightOption(result.output(), "node/2").get("type").textValue());
    }

    @Test
    void writesNumberedDirectionPoints() throws Exception {
        Result result = preprocessCross();

        JsonNode option = lightOption(result.output(), "node/1");
        assertEquals("Point", option.get("geometry").get("type").textValue());
        JsonNode directions = option.get("directions");
        assertEquals(4, directions.size());
        for (int i = 0; i < directions.size(); i++) {
            assertEquals(i + 1, directions.get(i).get("dirId").intValue());
        }
        JsonNode first = directions.get(0).get("geometry").get("coordinates");
        assertEquals(19.92, first.get(0).doubleValue(), 1e-9);
        assertEquals(50.061, first.get(1).doubleValue(), 1e-9);
    }

    @Test
    void lightAtRoadEndHasOneDirection() {
        LineString way = factory.createLineString(new Coordinate[]{
                new Coordinate(0, 0), new Coordinate(1, 0), new Coordinate(2, 0)
        });
        PreprocessingTrafficLight start = new PreprocessingTrafficLight(factory.createPoint(new Coordinate(0, 0)), "a");
        PreprocessingTrafficLight end = new PreprocessingTrafficLight(factory.createPoint(new Coordinate(2, 0)), "b");
        PreprocessingTrafficLight outside = new PreprocessingTrafficLight(factory.createPoint(new Coordinate(5, 5)), "c");

        StreetModelPreprocessor.resolveTrafficLightsDirections(
                new PreProcessingStreetModel(List.of(start, end, outside), List.of(way)));

        assertEquals(List.of(new Coordinate(1, 0)), start.getDirections());
        assertEquals(List.of(new Coordinate(1, 0)), end.getDirections());
        assertTrue(outside.getDirections().isEmpty());
    }

    @Test
    void rejectsTruncatedInput() throws Exception {
        JsonParser parser = mapper.getFactory().createParser("{\"features\": []");

        assertThrows(IOException.class, () -> preprocess(parser));
    }

    @Test
    void rejectsInputThatIsNotAnObject() throws Exception {
        JsonParser parser = mapper.getFactory().createParser("[1, 2]");

        assertThrows(IOException.class, () -> preprocess(parser));
    }
}
