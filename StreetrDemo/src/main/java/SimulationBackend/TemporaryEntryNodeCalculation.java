package SimulationBackend;

import DataModel.JunctionNode;

import java.util.ArrayList;
import java.util.List;
import java.util.Set;

public class TemporaryEntryNodeCalculation {
    private static final Set<String> major = Set.of("motorway", "trunk", "primary", "secondary");


    public static List<JunctionNode> CalculateEntryNodes(List<JunctionNode> Nodes){
        List <JunctionNode> EntryNodes = new ArrayList<>();
        for(JunctionNode node: Nodes){
            if(node.hasLights()) continue;
            Set<JunctionNode> inNodes = node.getIngoingNodes();
            Set<JunctionNode> outNodes = node.getOutgoingNodes();
            if (inNodes.size() > 1 || outNodes.size() > 1) continue; // By się nie respiły na skrzyżowaniach
            if(!inNodes.isEmpty()){
                boolean block= false;
                for (JunctionNode inNode: inNodes){
                    String kind = node.getStreetsMap().get(inNode).getStreetProperties().getHighway();
                    if (major.contains(kind)) {
                        block = true;
                        break;
                    }
                }
                if (block) continue;
            }
            EntryNodes.add(node);
        }
        return EntryNodes;
    }
}
