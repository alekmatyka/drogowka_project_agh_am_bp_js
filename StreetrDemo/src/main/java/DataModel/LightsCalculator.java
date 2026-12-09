package DataModel;
import DataModel.trafficResolvers.DefinedDirectionPhaseData;

import java.util.*;

public class LightsCalculator {
    static Random random = new Random(2137);
    static List<Integer> values = new ArrayList<>(List.of(-10, -5, -3, 0, 3, 5, 10, 12, 15));

    public static List<List<DefinedDirectionPhaseData>> augmentData(List<DefinedDirectionPhaseData> original,
                                                                    int sampleSize ) {
        int stop = 0;
        boolean block = true;
        List<List<DefinedDirectionPhaseData>> augmented = new ArrayList<>();
        while (augmented.size() < sampleSize) {
            List<DefinedDirectionPhaseData> current = new ArrayList<>();
            for (DefinedDirectionPhaseData data : original) {
                int duration = Math.max(5, data.duration() + values.get(random.nextInt(values.size())));
                current.add(new DefinedDirectionPhaseData(data.pass(), data.to(), duration));
            }
            if (!augmented.contains(current) || !block){
                augmented.add(current);
            } else {
                stop += 1;
                if (stop > 200){
                    block = false;
                }
            }
        }
        return augmented;
    }
}
