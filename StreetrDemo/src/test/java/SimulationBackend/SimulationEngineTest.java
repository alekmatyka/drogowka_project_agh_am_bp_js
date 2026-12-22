package SimulationBackend;

import DataModel.JunctionNode;
import DataModel.StreetModel;
import org.junit.jupiter.api.Test;
import org.locationtech.jts.geom.Coordinate;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.*;

class SimulationEngineTest {

    private StreetModel createEmptyModel() {
        return new StreetModel();
    }

    private StreetModel createModelWithNodes() {
        StreetModel model = new StreetModel();
        JunctionNode node1 = model.getOrCreateNode(new Coordinate(100, 100));
        JunctionNode node2 = model.getOrCreateNode(new Coordinate(200, 200));
        model.addCustomEntryNode(new DataModel.EntryNodeRecord(node1, 1, 1));
        model.addCustomEntryNode(new DataModel.EntryNodeRecord(node2, 1, 1));
        return model;
    }

    @Test
    void testConstructorWithEmptyModel() throws Exception {
        StreetModel model = createEmptyModel();
        UUID uuid = UUID.randomUUID();
        SimulationEngine engine = new SimulationEngine(uuid, model, 1.0, 0, 0.1);
        assertNotNull(engine);
        assertEquals(uuid, engine.getUuid());
        assertTrue(engine.getCars().isEmpty());
    }

    @Test
    void testGetUuid() throws Exception {
        UUID uuid = UUID.randomUUID();
        SimulationEngine engine = new SimulationEngine(uuid, createEmptyModel(), 1.0, 0, 0.1);
        assertEquals(uuid, engine.getUuid());
    }

    @Test
    void testGetCarsInitiallyEmpty() throws Exception {
        SimulationEngine engine = new SimulationEngine(UUID.randomUUID(), createEmptyModel(), 1.0, 0,
                0.1);
        assertNotNull(engine.getCars());
        assertTrue(engine.getCars().isEmpty());
    }

    @Test
    void testRunWithZeroTicks() throws Exception {
        SimulationEngine engine = new SimulationEngine(UUID.randomUUID(), createEmptyModel(), 1.0, 0,
                0.1);
        engine.run(0);
        assertTrue(engine.getCars().isEmpty());
    }

    @Test
    void testRunWithEmptyModel() throws Exception {
        SimulationEngine engine = new SimulationEngine(UUID.randomUUID(), createEmptyModel(), 1.0, 0,
                0.1);
        assertDoesNotThrow(() -> engine.run(5));
    }

    @Test
    void testGetAverageVelocityInitiallyZero() throws Exception {
        SimulationEngine engine = new SimulationEngine(UUID.randomUUID(), createEmptyModel(), 1.0, 0,
                0.1);
        assertEquals(0.0, engine.getAverageVelocity());
    }

    @Test
    void testGetThroughputTime() throws Exception {
        SimulationEngine engine = new SimulationEngine(UUID.randomUUID(), createEmptyModel(), 1.0, 0,
                0.1);
        assertEquals(60, engine.getThroughputTime());
    }

    @Test
    void testGetCarTotalIndexInitiallyZero() throws Exception {
        SimulationEngine engine = new SimulationEngine(UUID.randomUUID(), createEmptyModel(), 1.0, 0,
                0.1);
        assertEquals(0, engine.getCarTotalIndex());
    }

    @Test
    void testGetSnapshotWithNoCars() throws Exception {
        SimulationEngine engine = new SimulationEngine(UUID.randomUUID(), createEmptyModel(), 1.0, 0,
                0.1);
        assertTrue(engine.getSnapshot(100).isEmpty());
    }

    @Test
    void testGetLightsSnapshotWithNoLights() throws Exception {
        SimulationEngine engine = new SimulationEngine(UUID.randomUUID(), createEmptyModel(), 1.0, 0,
                0.1);
        assertTrue(engine.getLightsSnapshot(100).isEmpty());
    }

    @Test
    void testGetLightArrivalsWithNoLights() throws Exception {
        SimulationEngine engine = new SimulationEngine(UUID.randomUUID(), createEmptyModel(), 1.0, 0,
                0.1);
        assertTrue(engine.getLightArrivals().isEmpty());
    }

    @Test
    void testSampleArrivalsWithEmptyModel() throws Exception {
        SimulationEngine engine = new SimulationEngine(UUID.randomUUID(), createEmptyModel(), 1.0, 0,
                0.1);
        assertNotNull(engine.sampleArrivals(0, 5));
        assertTrue(engine.sampleArrivals(0, 5).isEmpty());
    }

    @Test
    void testConstructorWithCustomEntryNodes() throws Exception {
        StreetModel model = createModelWithNodes();
        SimulationEngine engine = new SimulationEngine(
                UUID.randomUUID(), model, 1.0, 0, 0.1);
        assertNotNull(engine);
        assertEquals(0, engine.getCarTotalIndex());
    }

    @Test
    void testRunDoesNotThrowWithCustomEntryNodes() throws Exception {
        StreetModel model = createModelWithNodes();
        SimulationEngine engine = new SimulationEngine(UUID.randomUUID(), model, 1.0, 0, 0.1);
        assertDoesNotThrow(() -> engine.run(5));
    }
}
