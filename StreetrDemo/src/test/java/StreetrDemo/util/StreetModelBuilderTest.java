package StreetrDemo.util;

import DataModel.EntryNodeRecord;
import DataModel.JunctionNode;
import DataModel.StreetModel;
import DataModel.trafficResolvers.DefinedDirectionPhaseData;
import DataModel.trafficResolvers.DefinedDirectionsTrafficResolver;
import DataModel.trafficResolvers.LightsTrafficResolver;
import DataModel.trafficResolvers.TrafficResolverType;
import Events.Event;
import Events.RoadCloseEvent;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.locationtech.jts.geom.Coordinate;
import util.StreetModelBuilder;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

public class StreetModelBuilderTest {

    private final ObjectMapper mapper = new ObjectMapper();
    private StreetModelBuilder builder;

    @BeforeEach
    void setUp() throws Exception {
        builder = new StreetModelBuilder();
    }

    private String resource(String path) throws Exception {
        try (InputStream input = getClass().getClassLoader().getResourceAsStream(path)) {
            return new String(input.readAllBytes(), StandardCharsets.UTF_8);
        }
    }

    private static JunctionNode lightNode(StreetModel model, String lightId) {
        return model.getNodes().stream()
                .filter(node -> lightId.equals(node.getLightId()))
                .findFirst()
                .orElseThrow();
    }

    private static LightsTrafficResolver light(StreetModel model, String lightId) {
        return (LightsTrafficResolver) lightNode(model, lightId).getTrafficResolver();
    }

    @Test
    void validHighwayTypeRejectsNonDrivableWays() {
        assertFalse(StreetModelBuilder.validHighwayType("footway"));
        assertFalse(StreetModelBuilder.validHighwayType("steps"));
        assertFalse(StreetModelBuilder.validHighwayType("path"));
        assertFalse(StreetModelBuilder.validHighwayType("cycleway"));
        assertFalse(StreetModelBuilder.validHighwayType("pedestrian"));
        assertFalse(StreetModelBuilder.validHighwayType("bus_stop"));
    }

    @Test
    void validHighwayTypeAcceptsRoadsAndLights() {
        assertTrue(StreetModelBuilder.validHighwayType("primary"));
        assertTrue(StreetModelBuilder.validHighwayType("residential"));
        assertTrue(StreetModelBuilder.validHighwayType("service"));
        assertTrue(StreetModelBuilder.validHighwayType("traffic_signals"));
    }

    @Test
    void buildFromFileCreatesNodeForEveryVertexOfDrivableRoads() {
        StreetModel model = builder.buildFromFile("util/cross.geojson");

        assertEquals(7, model.getNodeCount());
    }

    @Test
    void buildFromFileReturnsEmptyModelForMissingFile() {
        StreetModel model = builder.buildFromFile("util/missing.geojson");

        assertEquals(0, model.getNodeCount());
        assertTrue(model.getEvents().isEmpty());
    }

    @Test
    void buildFromFileWithUuidReturnsEmptyModelForMissingUpload() {
        StreetModel model = builder.buildFromFileWithUUID(UUID.randomUUID());

        assertEquals(0, model.getNodeCount());
    }

    @Test
    void buildFromPreprocessedFileReturnsEmptyModelForMissingFile() {
        StreetModel model = builder.buildFromPreprocessedFileWithUUID(UUID.randomUUID(), mapper.createObjectNode());

        assertEquals(0, model.getNodeCount());
    }

    @Test
    void buildFromFileWithUuidReadsUploadedFile() throws Exception {
        UUID uuid = UUID.randomUUID();
        Path file = Path.of("geojson", "data-" + uuid + ".json");
        Files.createDirectories(file.getParent());
        Files.writeString(file, resource("util/cross.geojson"));

        try {
            StreetModel model = builder.buildFromFileWithUUID(uuid);

            assertEquals(7, model.getNodeCount());
            assertEquals(2, model.getEvents().size());
            assertEquals(List.of(1, 3), light(model, "node/1").getPhases().get(0).pass());
        } finally {
            Files.deleteIfExists(file);
        }
    }

    @Test
    void buildFromPreprocessedFileReadsOptionsSeparately() throws Exception {
        UUID uuid = UUID.randomUUID();
        Path file = Path.of("preprocessed", "preprocessed-" + uuid + ".json");
        Files.createDirectories(file.getParent());
        JsonNode root = mapper.readTree(resource("util/cross.geojson"));
        JsonNode options = mapper.createObjectNode()
                .setAll(Map.of(
                        "entry_nodes", root.get("entry_nodes"),
                        "traffic_lights", root.get("traffic_lights"),
                        "events", root.get("events")
                ));
        Files.writeString(file, mapper.writeValueAsString(mapper.createObjectNode().set("features", root.get("features"))));

        try {
            StreetModel model = builder.buildFromPreprocessedFileWithUUID(uuid, options);

            assertEquals(7, model.getNodeCount());
            assertEquals(1, model.getCustomEntryNodes().size());
            assertEquals(2, model.getEvents().size());
            assertEquals(15, light(model, "node/1").getPhases().get(1).duration());
        } finally {
            Files.deleteIfExists(file);
        }
    }

    @Test
    void lightKindDependsOnNeighbourCount() {
        StreetModel model = builder.buildFromFile("util/cross.geojson");

        assertEquals(TrafficResolverType.LIGHTS_MULTI_DIRECTION, light(model, "node/1").getType());
        assertEquals(TrafficResolverType.LIGHTS_SINGLE, light(model, "node/2").getType());
        assertTrue(lightNode(model, "node/1").hasLights());
        assertTrue(lightNode(model, "node/2").hasLights());
    }

    @Test
    void nodesWithoutLightsGetRightHandResolver() {
        StreetModel model = builder.buildFromFile("util/cross.geojson");

        long withoutLights = model.getNodes().stream()
                .filter(node -> node.getLightId() == null)
                .peek(node -> assertEquals(TrafficResolverType.RIGHT_HAND, node.getTrafficResolver().getType()))
                .count();

        assertEquals(5, withoutLights);
    }

    @Test
    void lightDirectionsAreMatchedToNeighbouringNodes() {
        StreetModel model = builder.buildFromFile("util/cross.geojson");
        JunctionNode center = lightNode(model, "node/1");
        LightsTrafficResolver resolver = light(model, "node/1");

        assertEquals(4, resolver.getDirections().size());
        for (JunctionNode direction : resolver.getDirections().values()) {
            assertTrue(center.getStreetsMap().containsKey(direction));
        }
    }

    @Test
    void oneWayRoadOnlyConnectsForward() {
        StreetModel model = builder.buildFromFile("util/cross.geojson");
        JunctionNode center = lightNode(model, "node/1");
        LightsTrafficResolver resolver = light(model, "node/1");
        JunctionNode east = resolver.getDirections().get(2);
        JunctionNode west = resolver.getDirections().get(4);

        assertTrue(center.getIngoingNodes().contains(west));
        assertFalse(center.getOutgoingNodes().contains(west));
        assertTrue(center.getOutgoingNodes().contains(east));
        assertFalse(center.getIngoingNodes().contains(east));
        assertTrue(west.getOutgoingNodes().contains(center));
        assertFalse(east.getOutgoingNodes().contains(center));
    }

    @Test
    void twoWayRoadConnectsBothWays() {
        StreetModel model = builder.buildFromFile("util/cross.geojson");
        JunctionNode center = lightNode(model, "node/1");
        JunctionNode north = light(model, "node/1").getDirections().get(1);

        assertTrue(center.getIngoingNodes().contains(north));
        assertTrue(center.getOutgoingNodes().contains(north));
        assertEquals(3, center.getIngoingNodes().size());
        assertEquals(3, center.getOutgoingNodes().size());
    }

    @Test
    void backwardOneWayRoadIsReversed() {
        StreetModel model = builder.buildFromFile("util/cross_group.geojson");
        JunctionNode center = lightNode(model, "node/1");
        LightsTrafficResolver resolver = light(model, "node/1");

        assertTrue(center.getIngoingNodes().contains(resolver.getDirections().get(4)));
        assertTrue(center.getOutgoingNodes().contains(resolver.getDirections().get(2)));
        assertFalse(center.getOutgoingNodes().contains(resolver.getDirections().get(4)));
    }

    @Test
    void multipleLightPhasesAreReadFromOptions() {
        StreetModel model = builder.buildFromFile("util/cross.geojson");

        assertEquals(
                List.of(
                        new DefinedDirectionPhaseData(List.of(1, 3), List.of(0), 20),
                        new DefinedDirectionPhaseData(List.of(4), List.of(1, 3), 15)
                ),
                light(model, "node/1").getPhases()
        );
    }

    @Test
    void singleLightWithoutPhasesGetsDefaultCycle() {
        StreetModel model = builder.buildFromFile("util/cross.geojson");
        LightsTrafficResolver resolver = light(model, "node/2");

        assertEquals(2, resolver.getDirections().size());
        assertEquals(
                List.of(
                        new DefinedDirectionPhaseData(List.of(1, 2), List.of(), 30),
                        new DefinedDirectionPhaseData(List.of(), List.of(), 30)
                ),
                resolver.getPhases()
        );
    }

    @Test
    void customEntryNodesOnlyMatchExistingNodes() {
        StreetModel model = builder.buildFromFile("util/cross.geojson");
        JunctionNode north = light(model, "node/1").getDirections().get(1);

        assertEquals(1, model.getCustomEntryNodes().size());
        EntryNodeRecord entry = model.getCustomEntryNodes().iterator().next();
        assertSame(north, entry.node());
        assertEquals(5, entry.SourcePriority());
        assertEquals(2, entry.DestinationPriority());
    }

    @Test
    void closeEventsAreReadFromNodesAndWays() {
        StreetModel model = builder.buildFromFile("util/cross.geojson");
        LightsTrafficResolver single = light(model, "node/2");
        JunctionNode south = single.getDirections().get(1);
        JunctionNode southEnd = single.getDirections().get(2);

        List<Event> events = model.getEvents();
        assertEquals(2, events.size());

        RoadCloseEvent byNodes = (RoadCloseEvent) events.get(0);
        assertEquals(10, byNodes.getAppearanceTime());
        assertEquals(List.of(southEnd), byNodes.getClosedNodes());

        RoadCloseEvent byWays = (RoadCloseEvent) events.get(1);
        assertEquals(30, byWays.getAppearanceTime());
        assertEquals(2, byWays.getClosedNodes().size());
        assertTrue(byWays.getClosedNodes().contains(south));
        assertTrue(byWays.getClosedNodes().contains(single.getNode()));
    }

    @Test
    void groupPhasesReplaceOwnPhasesOfEveryLight() {
        StreetModel model = builder.buildFromFile("util/cross_group.geojson");
        LightsTrafficResolver multi = light(model, "node/1");
        LightsTrafficResolver single = light(model, "node/2");

        assertTrue(multi.isGroup());
        assertTrue(single.isGroup());
        assertEquals(4, multi.getDirections().size());
        assertEquals(
                List.of(
                        new DefinedDirectionPhaseData(List.of(1, 3), List.of(0), 25),
                        new DefinedDirectionPhaseData(List.of(4), List.of(), 10)
                ),
                multi.getPhases()
        );
        assertEquals(
                List.of(
                        new DefinedDirectionPhaseData(List.of(1, 2), List.of(0), 25),
                        new DefinedDirectionPhaseData(List.of(), List.of(), 10)
                ),
                single.getPhases()
        );
    }

    @Test
    void registerLightPhasesUsesGivenDurationOverPhaseDuration() throws Exception {
        DefinedDirectionsTrafficResolver resolver = new DefinedDirectionsTrafficResolver(new JunctionNode(new Coordinate(0, 0)));
        JsonNode phases = mapper.readTree("[{\"duration\": 5, \"pass\": [1]}, {\"duration\": 7, \"pass\": [2], \"to\": [3]}]");

        builder.registerLightPhases(resolver, phases, 40);

        assertEquals(
                List.of(
                        new DefinedDirectionPhaseData(List.of(1), List.of(), 40),
                        new DefinedDirectionPhaseData(List.of(2), List.of(3), 40)
                ),
                resolver.getPhases()
        );
    }

    @Test
    void registerLightPhasesReadsDurationOfEachPhase() throws Exception {
        DefinedDirectionsTrafficResolver resolver = new DefinedDirectionsTrafficResolver(new JunctionNode(new Coordinate(0, 0)));
        JsonNode phases = mapper.readTree("[{\"duration\": 5, \"pass\": [1]}, {\"duration\": 7, \"pass\": [2], \"to\": [3]}]");

        builder.registerLightPhases(resolver, phases, null);

        assertEquals(5, resolver.getPhases().get(0).duration());
        assertEquals(7, resolver.getPhases().get(1).duration());
    }

    @Test
    void registerLightDirectionsRejectsNodeNotConnectedToLight() throws Exception {
        StreetModel model = builder.buildFromFile("util/cross.geojson");
        LightsTrafficResolver resolver = light(model, "node/2");
        JsonNode directions = mapper.readTree(
                "[{\"dirId\": 3, \"geometry\": {\"type\": \"Point\", \"coordinates\": [19.95, 50.09]}}]");

        assertThrows(RuntimeException.class, () -> builder.registerLightDirections(resolver, directions));
        assertFalse(resolver.getDirections().containsKey(3));
    }

    @Test
    void registerLightDirectionsSkipsDirectionZero() throws Exception {
        StreetModel model = builder.buildFromFile("util/cross.geojson");
        LightsTrafficResolver resolver = light(model, "node/2");
        JsonNode directions = mapper.readTree(
                "[{\"dirId\": 0, \"geometry\": {\"type\": \"Point\", \"coordinates\": [19.95, 50.09]}}]");

        builder.registerLightDirections(resolver, directions);

        assertFalse(resolver.getDirections().containsKey(0));
        assertEquals(2, resolver.getDirections().size());
    }
}
