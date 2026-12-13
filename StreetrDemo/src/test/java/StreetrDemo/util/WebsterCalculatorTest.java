package StreetrDemo.util;

import DataModel.JunctionNode;
import DataModel.LightArrivals;
import DataModel.StreetModel;
import DataModel.trafficResolvers.DefinedDirectionPhaseData;
import DataModel.trafficResolvers.LightsTrafficResolver;
import org.junit.jupiter.api.Test;
import util.StreetModelBuilder;
import util.WebsterCalculator;

import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.*;

public class WebsterCalculatorTest {

    private static final int TICKS = 10000;

    private static StreetModel build(String path) throws Exception {
        return new StreetModelBuilder().buildFromFile(path);
    }

    private static LightsTrafficResolver light(StreetModel model, String lightId) {
        return (LightsTrafficResolver) model.getNodes().stream()
                .filter(node -> lightId.equals(node.getLightId()))
                .findFirst()
                .orElseThrow()
                .getTrafficResolver();
    }

    private static List<Integer> durations(LightsTrafficResolver light) {
        return light.getPhases().stream().map(DefinedDirectionPhaseData::duration).toList();
    }

    private static Set<JunctionNode> nodes(StreetModel model) {
        return new HashSet<>(model.getNodes());
    }

    @Test
    void splitsGreenInProportionToBusiestDirectionOfEachPhase() throws Exception {
        StreetModel model = build("util/cross.geojson");
        List<LightArrivals> arrivals = List.of(new LightArrivals("node/1", Map.of(1, 700, 3, 350, 4, 350)));

        WebsterCalculator.applyWebster(nodes(model), arrivals, TICKS);

        assertEquals(List.of(9, 7), durations(light(model, "node/1")));
    }

    @Test
    void keepsDirectionsOfPhases() throws Exception {
        StreetModel model = build("util/cross.geojson");
        List<LightArrivals> arrivals = List.of(new LightArrivals("node/1", Map.of(1, 700, 3, 350, 4, 350)));

        WebsterCalculator.applyWebster(nodes(model), arrivals, TICKS);

        List<DefinedDirectionPhaseData> phases = light(model, "node/1").getPhases();
        assertEquals(List.of(1, 3), phases.get(0).pass());
        assertEquals(List.of(0), phases.get(0).to());
        assertEquals(List.of(4), phases.get(1).pass());
        assertEquals(List.of(1, 3), phases.get(1).to());
    }

    @Test
    void saturatedLightGetsMaximumCycle() throws Exception {
        StreetModel model = build("util/cross.geojson");
        List<LightArrivals> arrivals = List.of(new LightArrivals("node/1", Map.of(1, 3500, 3, 0, 4, 0)));

        WebsterCalculator.applyWebster(nodes(model), arrivals, TICKS);

        assertEquals(List.of(118, 2), durations(light(model, "node/1")));
    }

    @Test
    void phaseWithoutDemandOnlyKeepsLostTime() throws Exception {
        StreetModel model = build("util/cross.geojson");
        List<LightArrivals> arrivals = List.of(new LightArrivals("node/1", Map.of(1, 700, 3, 0, 4, 0)));

        WebsterCalculator.applyWebster(nodes(model), arrivals, TICKS);

        assertEquals(2, durations(light(model, "node/1")).get(1));
    }

    @Test
    void minimumGreenIsScaledToFitMaximumCycle() throws Exception {
        StreetModel model = build("util/cross.geojson");
        List<LightArrivals> arrivals = List.of(new LightArrivals("node/1", Map.of(1, 3150, 3, 0, 4, 4)));

        WebsterCalculator.applyWebster(nodes(model), arrivals, TICKS);

        List<Integer> durations = durations(light(model, "node/1"));
        assertEquals(7, durations.get(1));
        assertTrue(durations.get(0) > 100);
        assertTrue(durations.stream().mapToInt(Integer::intValue).sum() <= 120);
    }

    @Test
    void singleLightsAreLeftUntouched() throws Exception {
        StreetModel model = build("util/cross.geojson");
        List<LightArrivals> arrivals = List.of(
                new LightArrivals("node/1", Map.of(1, 700, 3, 350, 4, 350)),
                new LightArrivals("node/2", Map.of(1, 900, 2, 900))
        );

        WebsterCalculator.applyWebster(nodes(model), arrivals, TICKS);

        assertEquals(List.of(30, 30), durations(light(model, "node/2")));
    }

    @Test
    void groupedLightsAreLeftUntouched() throws Exception {
        StreetModel model = build("util/cross_group.geojson");
        List<LightArrivals> arrivals = List.of(new LightArrivals("node/1", Map.of(1, 700, 2, 0, 3, 350, 4, 350)));

        WebsterCalculator.applyWebster(nodes(model), arrivals, TICKS);

        assertEquals(List.of(25, 10), durations(light(model, "node/1")));
    }
}
