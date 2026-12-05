package DataModel;
import DataModel.trafficResolvers.DefinedDirectionPhaseData;

import java.util.*;

public class LightsCalculator {
    List<DefinedDirectionPhaseData> original;
    Set<List<DefinedDirectionPhaseData>> augmented = new HashSet<>();
    Random random = new Random(2137);
    List<Integer> values = new ArrayList<>(List.of(-10, -5, 0, 5, 10));

    public LightsCalculator(List<DefinedDirectionPhaseData> basic){
            original = basic;
    }

    public Set<List<DefinedDirectionPhaseData>> getAugmented() {
        return augmented;
    }

    public void augmentData(int sampleSize) {
        while (augmented.size() < sampleSize) {
            List<DefinedDirectionPhaseData> current = new ArrayList<>();
            for (DefinedDirectionPhaseData data : original) {
                int duration = Math.max(10, data.duration() + values.get(random.nextInt(values.size())));
                current.add(new DefinedDirectionPhaseData(data.pass(), data.to(), duration));
            }
            augmented.add(current);
        }
    }
}
